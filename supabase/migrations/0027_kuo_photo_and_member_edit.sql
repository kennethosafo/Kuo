-- Kuo: (1) a photo for each Kuo, (2) any member — not just the
-- creator — can rename a Kuo or change its photo, with the change
-- visible to everyone via the same read paths already in place
-- (communities_with_membership, the community detail header, the
-- chat header).
-- Run after 0026_fix_kuo_messages_recursion.sql.
-- Idempotent throughout (if-not-exists / drop-if-exists / or-replace)
-- so it can be safely re-run after a partial failure.

alter table public.communities add column if not exists avatar_url text;

-- ============================================================
-- 1. Any member can update name/description/avatar_url — but not
-- created_by, which is protected by the trigger below regardless of
-- what a client sends, same "never trust the client for provenance
-- fields" posture used elsewhere (author_id, sender_id, etc.).
-- ============================================================
drop policy if exists "communities_update_member" on public.communities;
create policy "communities_update_member" on public.communities
  for update using (
    exists (
      select 1 from public.community_members m
      where m.community_id = communities.id and m.user_id = auth.uid()
    )
  ) with check (
    exists (
      select 1 from public.community_members m
      where m.community_id = communities.id and m.user_id = auth.uid()
    )
  );

create or replace function public.protect_community_created_by()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  new.created_by := old.created_by;
  return new;
end;
$$;

drop trigger if exists trg_protect_community_created_by on public.communities;
create trigger trg_protect_community_created_by
  before update on public.communities
  for each row execute function public.protect_community_created_by();

-- ============================================================
-- 2. Append avatar_url. Column order matches
-- 0024_kuo_chat_unread.sql exactly, new column appended after
-- unread_message_count — CREATE OR REPLACE VIEW errors on reordering.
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
  c.avatar_url
from public.communities c
order by c.name asc;

grant select on public.communities_with_membership to authenticated;

-- ============================================================
-- 3. community-icons storage bucket. Keyed on the community's own id
-- as the folder prefix (not a user's upload_token) — community ids
-- aren't identity-sensitive the way a user's are, and the RLS check
-- here is a membership check, not a personal-ownership check. INSERT,
-- SELECT and UPDATE are all included from the start this time — the
-- avatar/cover bucket work already established that upsert needs
-- SELECT+UPDATE, not just INSERT.
-- ============================================================
insert into storage.buckets (id, name, public)
values ('community-icons', 'community-icons', true)
on conflict (id) do nothing;

drop policy if exists "community_icons_insert_member" on storage.objects;
create policy "community_icons_insert_member" on storage.objects
  for insert with check (
    bucket_id = 'community-icons'
    and exists (
      select 1 from public.community_members m
      where m.community_id = ((storage.foldername(name))[1])::uuid and m.user_id = auth.uid()
    )
  );

drop policy if exists "community_icons_select_member" on storage.objects;
create policy "community_icons_select_member" on storage.objects
  for select using (
    bucket_id = 'community-icons'
    and exists (
      select 1 from public.community_members m
      where m.community_id = ((storage.foldername(name))[1])::uuid and m.user_id = auth.uid()
    )
  );

drop policy if exists "community_icons_update_member" on storage.objects;
create policy "community_icons_update_member" on storage.objects
  for update using (
    bucket_id = 'community-icons'
    and exists (
      select 1 from public.community_members m
      where m.community_id = ((storage.foldername(name))[1])::uuid and m.user_id = auth.uid()
    )
  );

drop policy if exists "community_icons_delete_member" on storage.objects;
create policy "community_icons_delete_member" on storage.objects
  for delete using (
    bucket_id = 'community-icons'
    and exists (
      select 1 from public.community_members m
      where m.community_id = ((storage.foldername(name))[1])::uuid and m.user_id = auth.uid()
    )
  );
