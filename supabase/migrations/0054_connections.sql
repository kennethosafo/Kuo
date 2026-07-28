-- Kuo: Connections — a mutual friend system (LinkedIn/Facebook-style
-- request+accept, not a one-way Instagram/Twitter follow). Deliberately
-- has ZERO effect on the main feed for now — no ranking boost, no
-- separate "Connections" feed lens. It's purely a social graph: a
-- Connections list screen, a Connect/Accept/Decline button on a
-- person's profile, and a notification when someone sends or accepts
-- a request. If a "Connections" feed lens or ranking boost is wanted
-- later, it reads from this same table — nothing here needs to change
-- for that to be added on top.
--
-- One row per pair, ever, regardless of direction — user_low/user_high
-- (generated, sorted) with a unique constraint makes "A already has a
-- pending/accepted row with B" a hard DB guarantee, not just app
-- logic, so a race between two people connecting to each other at the
-- same instant can't produce two rows. All writes go through the
-- SECURITY DEFINER functions below (mirroring join_kuo_by_invite_code
-- etc.) — no direct insert/update/delete policy — because the
-- "someone already requested you? auto-accept instead of duplicating"
-- logic has to be centralized somewhere, and a plain RLS policy can't
-- express it.
--
-- Run after 0053_kuo_discovery_upgrade.sql.

-- ============================================================
-- 1. connections
-- ============================================================
create table public.connections (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null references public.profiles (id) on delete cascade,
  addressee_id uuid not null references public.profiles (id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted')),
  created_at timestamptz not null default now(),
  responded_at timestamptz,
  user_low uuid generated always as (least(requester_id, addressee_id)) stored,
  user_high uuid generated always as (greatest(requester_id, addressee_id)) stored,
  check (requester_id <> addressee_id),
  unique (user_low, user_high)
);

create index connections_requester_idx on public.connections (requester_id);
create index connections_addressee_idx on public.connections (addressee_id);

alter table public.connections enable row level security;

-- Only the two people in a row can ever see it — same "aggregate/
-- relationship data isn't publicly browsable" posture as
-- community_members. No insert/update/delete policy at all: every
-- write goes through the functions below.
create policy "connections_select_own" on public.connections
  for select using (auth.uid() in (requester_id, addressee_id));

-- ============================================================
-- 2. notifications: two new types, no new columns — actor_id/
-- recipient_id (already generic) fully describe "who did what to
-- whom" for these same as they do for like/comment/mention.
-- ============================================================
alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications add constraint notifications_type_check
  check (type in ('like', 'comment', 'reply', 'mention', 'kuo_message', 'connection_request', 'connection_accepted'));

-- ============================================================
-- 3. send_connection_request — the "Connect" button's action.
-- If the target already sent ME a pending request, this accepts it
-- instead of erroring or creating a duplicate: two people tapping
-- Connect on each other (before either sees the other's request) is a
-- completely normal race, and the correct outcome is just "you're
-- connected," not "sorry, try again."
-- ============================================================
create or replace function public.send_connection_request(target_user_id uuid)
returns public.connections
language plpgsql
security definer
set search_path = public
as $$
declare
  existing public.connections;
  result public.connections;
begin
  if target_user_id = auth.uid() then
    raise exception 'You cannot connect with yourself';
  end if;

  select * into existing from public.connections
  where user_low = least(auth.uid(), target_user_id) and user_high = greatest(auth.uid(), target_user_id);

  if existing.id is not null then
    if existing.status = 'accepted' then
      raise exception 'You are already connected';
    end if;

    if existing.requester_id = auth.uid() then
      raise exception 'Request already sent';
    end if;

    -- They already requested us — accept it rather than duplicate.
    update public.connections
    set status = 'accepted', responded_at = now()
    where id = existing.id
    returning * into result;

    insert into public.notifications (recipient_id, actor_id, type)
    values (existing.requester_id, auth.uid(), 'connection_accepted');

    return result;
  end if;

  insert into public.connections (requester_id, addressee_id)
  values (auth.uid(), target_user_id)
  returning * into result;

  insert into public.notifications (recipient_id, actor_id, type)
  values (target_user_id, auth.uid(), 'connection_request');

  return result;
end;
$$;

grant execute on function public.send_connection_request(uuid) to authenticated;

-- ============================================================
-- 4. respond_connection_request — accept or decline an incoming
-- request. Declining deletes the row rather than storing a
-- 'declined' status: there's no product need to remember a decline
-- forever, and leaving no trace means the other person could send a
-- fresh request later without being permanently blocked by this one.
-- ============================================================
create or replace function public.respond_connection_request(request_id uuid, accept boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  target public.connections;
begin
  select * into target from public.connections where id = request_id;

  if target.id is null then
    raise exception 'Request not found';
  end if;
  if target.addressee_id <> auth.uid() then
    raise exception 'Only the recipient can respond to this request';
  end if;
  if target.status <> 'pending' then
    raise exception 'This request has already been resolved';
  end if;

  if accept then
    update public.connections set status = 'accepted', responded_at = now() where id = request_id;
    insert into public.notifications (recipient_id, actor_id, type)
    values (target.requester_id, auth.uid(), 'connection_accepted');
  else
    delete from public.connections where id = request_id;
  end if;
end;
$$;

grant execute on function public.respond_connection_request(uuid, boolean) to authenticated;

-- ============================================================
-- 5. remove_connection — cancel a request you sent, or unfriend an
-- existing connection. Same function either way since both are just
-- "delete the row between us," and the caller must be one of the two
-- people in it.
-- ============================================================
create or replace function public.remove_connection(other_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from public.connections
  where user_low = least(auth.uid(), other_user_id) and user_high = greatest(auth.uid(), other_user_id)
    and auth.uid() in (requester_id, addressee_id);
end;
$$;

grant execute on function public.remove_connection(uuid) to authenticated;

-- ============================================================
-- 6. connections_with_profile — the only read path, mirroring the
-- communities_with_membership pattern: always expressed relative to
-- the caller ("the other person", "am I the requester"), never the
-- raw requester/addressee columns directly.
-- ============================================================
create view public.connections_with_profile
with (security_invoker = false)
as
select
  c.id,
  c.status,
  c.created_at,
  c.responded_at,
  (c.requester_id = auth.uid()) as is_requester,
  case when c.requester_id = auth.uid() then c.addressee_id else c.requester_id end as other_user_id,
  other.full_name as other_full_name,
  other.avatar_url as other_avatar_url,
  other.year_level as other_year_level,
  other.school as other_school
from public.connections c
join public.profiles other on other.id = (case when c.requester_id = auth.uid() then c.addressee_id else c.requester_id end)
where c.requester_id = auth.uid() or c.addressee_id = auth.uid();

grant select on public.connections_with_profile to authenticated;

-- ============================================================
-- 7. profile_view — a person's public-facing profile by id, for the
-- new /user/[id] screen. profiles itself has no select policy beyond
-- your own row (profiles_select_own, 0001), and profiles_search
-- (0014/0016) is search-result-shaped (no bio, excludes yourself) —
-- neither fits "view this specific person's full profile page."
-- show_year_level redaction mirrors feed_posts' author_year_level
-- exactly (0047), same rule applied in a second place.
-- ============================================================
create view public.profile_view
with (security_invoker = false)
as
select
  p.id,
  p.full_name,
  case when p.show_year_level then p.year_level else null end as year_level,
  p.school,
  p.avatar_url,
  p.bio
from public.profiles p;

grant select on public.profile_view to authenticated;
