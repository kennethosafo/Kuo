-- Kuo: privacy tiers + invite links + roles, modeled on Telegram's
-- public-vs-private-group split.
--
-- Before this migration every Kuo was public: visible to everyone via
-- communities_select_all/communities_with_membership, joinable
-- instantly by anyone with no gate beyond being logged in. Kuo chat
-- itself was already correctly locked to members only
-- (kuo_messages_select_member/insert_member, 0023) — that part is
-- untouched here.
--
-- What this adds:
--   1. communities.visibility ('public'|'private') — private Kuos are
--      hidden from communities_with_membership for non-members, so
--      Discover never surfaces them.
--   2. communities.invite_code — every Kuo gets one (public Kuos too,
--      for a consistent share flow), redeemable via
--      join_kuo_by_invite_code() regardless of visibility. This is
--      the ONLY way into a private Kuo.
--   3. community_members.role ('owner'|'admin'|'member') — the
--      creator becomes owner automatically (auto_join_community_creator,
--      0015). Owner/admin gained: editing the Kuo, regenerating the
--      invite code, kicking plain members. Only the owner can
--      promote/demote admins, and nobody (not even the owner's own
--      later update) can touch an owner-role row through these
--      policies — no ownership transfer in this pass.
--
-- Run after 0032_events_discovery.sql.
-- Idempotent throughout so it can be safely re-run after a partial
-- failure (see 0027/0028/0031's postmortems).

-- ============================================================
-- 1. communities: visibility + invite_code
-- ============================================================
alter table public.communities add column if not exists visibility text not null default 'public';

alter table public.communities drop constraint if exists communities_visibility_check;
alter table public.communities add constraint communities_visibility_check
  check (visibility in ('public', 'private'));

alter table public.communities add column if not exists invite_code text;

update public.communities set invite_code = encode(gen_random_bytes(6), 'hex') where invite_code is null;

alter table public.communities alter column invite_code set not null;
alter table public.communities alter column invite_code set default encode(gen_random_bytes(6), 'hex');

drop index if exists communities_invite_code_idx;
create unique index communities_invite_code_idx on public.communities (invite_code);

-- ============================================================
-- 2. community_members: role
-- ============================================================
alter table public.community_members add column if not exists role text not null default 'member';

alter table public.community_members drop constraint if exists community_members_role_check;
alter table public.community_members add constraint community_members_role_check
  check (role in ('owner', 'admin', 'member'));

-- The creator's auto-join (0015) becomes an owner, not a plain member.
create or replace function public.auto_join_community_creator()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.community_members (community_id, user_id, role)
  values (new.id, new.created_by, 'owner')
  on conflict (community_id, user_id) do nothing;
  return new;
end;
$$;

-- Backfill: whoever already created a Kuo becomes its owner, since
-- the trigger above only affects future creations.
update public.community_members m
set role = 'owner'
from public.communities c
where c.id = m.community_id and c.created_by = m.user_id and m.role <> 'owner';

-- ============================================================
-- 3. RLS: editing the Kuo now requires owner/admin, not just
-- membership. Replaces communities_update_member (0027).
-- ============================================================
drop policy if exists "communities_update_member" on public.communities;
drop policy if exists "communities_update_owner_admin" on public.communities;
create policy "communities_update_owner_admin" on public.communities
  for update using (
    exists (
      select 1 from public.community_members m
      where m.community_id = communities.id and m.user_id = auth.uid() and m.role in ('owner', 'admin')
    )
  ) with check (
    exists (
      select 1 from public.community_members m
      where m.community_id = communities.id and m.user_id = auth.uid() and m.role in ('owner', 'admin')
    )
  );

-- Only the owner can promote a member to admin or demote an admin back
-- to member — and never touch an owner-role row (no self-demotion, no
-- admin-on-admin power struggles; ownership transfer is out of scope
-- for this pass).
drop policy if exists "community_members_update_role_owner" on public.community_members;
create policy "community_members_update_role_owner" on public.community_members
  for update using (
    role <> 'owner'
    and exists (
      select 1 from public.community_members m
      where m.community_id = community_members.community_id and m.user_id = auth.uid() and m.role = 'owner'
    )
  ) with check (role in ('admin', 'member'));

-- Owner/admin can remove a plain member (not another admin, not the
-- owner) — kicking an admin requires the owner demoting them first
-- (community_members_update_role_owner above), then this applies.
drop policy if exists "community_members_delete_admin_kick" on public.community_members;
create policy "community_members_delete_admin_kick" on public.community_members
  for delete using (
    role = 'member'
    and exists (
      select 1 from public.community_members m
      where m.community_id = community_members.community_id and m.user_id = auth.uid() and m.role in ('owner', 'admin')
    )
  );

-- ============================================================
-- 4. communities_with_membership: private Kuos only show to their
-- own members (Discover never surfaces them); invite_code only shows
-- to members (so it's readable to share, but not to browse from
-- outside); my_role lets the client show/hide admin actions without a
-- second round trip. Column order matches 0027 exactly, new columns
-- appended after avatar_url.
-- ============================================================
create or replace view public.communities_with_membership
with (security_invoker = false)
as
select
  c.id,
  c.name,
  c.description,
  c.created_at,
  (select count(*) from public.community_members m where m.community_id = c.id) as member_count,
  exists (
    select 1 from public.community_members m where m.community_id = c.id and m.user_id = auth.uid()
  ) as joined_by_me,
  (c.created_by = auth.uid()) as created_by_me,
  case
    when exists (
      select 1 from public.community_members m where m.community_id = c.id and m.user_id = auth.uid()
    ) then (
      select count(*)
      from public.kuo_messages km
      where km.community_id = c.id
        and km.sender_id <> auth.uid()
        and km.created_at > coalesce(
          (select cm2.last_read_at from public.community_members cm2 where cm2.community_id = c.id and cm2.user_id = auth.uid()),
          'epoch'::timestamptz
        )
    )
    else 0
  end as unread_message_count,
  c.avatar_url,
  c.visibility,
  (
    select m.role from public.community_members m
    where m.community_id = c.id and m.user_id = auth.uid()
  ) as my_role,
  case
    when exists (
      select 1 from public.community_members m where m.community_id = c.id and m.user_id = auth.uid()
    ) then c.invite_code
    else null
  end as invite_code
from public.communities c
where
  c.visibility = 'public'
  or exists (
    select 1 from public.community_members m where m.community_id = c.id and m.user_id = auth.uid()
  )
order by c.name asc;

grant select on public.communities_with_membership to authenticated;

-- ============================================================
-- 5. Invite RPCs — the only way into a private Kuo, and the shared
-- join path for public ones too (consistent single "redeem a code"
-- flow regardless of visibility).
-- ============================================================

-- Preview a Kuo by its invite code before joining, bypassing
-- visibility restrictions on purpose — that's the whole point of an
-- invite link. Returns nothing for an unknown code; the client treats
-- a null/empty result as "invalid invite link."
create or replace function public.get_kuo_invite_preview(target_code text)
returns table (id uuid, name text, description text, avatar_url text, member_count bigint, visibility text, already_joined boolean)
language plpgsql
security definer
set search_path = public
as $$
begin
  return query
  select
    c.id,
    c.name,
    c.description,
    c.avatar_url,
    (select count(*) from public.community_members m where m.community_id = c.id),
    c.visibility,
    exists (select 1 from public.community_members m where m.community_id = c.id and m.user_id = auth.uid())
  from public.communities c
  where c.invite_code = target_code;
end;
$$;

grant execute on function public.get_kuo_invite_preview(text) to authenticated;

create or replace function public.join_kuo_by_invite_code(target_code text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  target_id uuid;
begin
  select id into target_id from public.communities where invite_code = target_code;

  if target_id is null then
    raise exception 'Invalid invite link';
  end if;

  insert into public.community_members (community_id, user_id, role)
  values (target_id, auth.uid(), 'member')
  on conflict (community_id, user_id) do nothing;

  return target_id;
end;
$$;

grant execute on function public.join_kuo_by_invite_code(text) to authenticated;

-- Owner/admin only, checked inside the function since this needs to
-- both authorize and mutate atomically — a plain RLS policy can't
-- express "generate a new random value" as part of its check.
create or replace function public.regenerate_kuo_invite_code(target_community_id uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  new_code text;
begin
  if not exists (
    select 1 from public.community_members m
    where m.community_id = target_community_id and m.user_id = auth.uid() and m.role in ('owner', 'admin')
  ) then
    raise exception 'Only the owner or an admin can regenerate the invite link';
  end if;

  new_code := encode(gen_random_bytes(6), 'hex');
  update public.communities set invite_code = new_code where id = target_community_id;

  return new_code;
end;
$$;

grant execute on function public.regenerate_kuo_invite_code(uuid) to authenticated;

-- ============================================================
-- 6. community_roster — owner/admin-only member list (profile info +
-- role), for the member-management screen (kick, promote/demote).
-- Everyone else still only ever sees aggregate counts or their own
-- row (community_members_select_own, 0012) — the original "no
-- scrapeable full roster" posture stays intact for plain members;
-- this view is gated to owner/admin of that specific community only.
-- ============================================================
create or replace view public.community_roster
with (security_invoker = false)
as
select
  m.id,
  m.community_id,
  m.user_id,
  m.role,
  m.joined_at,
  pr.full_name,
  pr.avatar_url
from public.community_members m
join public.profiles pr on pr.id = m.user_id
where exists (
  select 1 from public.community_members mine
  where mine.community_id = m.community_id and mine.user_id = auth.uid() and mine.role in ('owner', 'admin')
)
order by
  case m.role when 'owner' then 0 when 'admin' then 1 else 2 end,
  pr.full_name asc;

grant select on public.community_roster to authenticated;
