-- The "action" half of blocking: forming/accepting a block relationship,
-- and stopping NEW connection requests, DMs, and messages between
-- blocked parties. Read-side filtering (0065) hides content that
-- already exists; this migration stops new relationships from forming.
--
-- Run after 0065_blocks_read_filtering.sql.

-- ============================================================
-- 1. block_user / unblock_user — the only sanctioned way to write to
-- blocks (RLS on the table is still the real enforcement; this is
-- SECURITY DEFINER purely so blocking can also clean up any existing
-- connection in the same call, matching connections' own
-- remove_connection() pattern).
-- ============================================================
create or replace function public.block_user(target_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if target_user_id = auth.uid() then
    raise exception 'You cannot block yourself';
  end if;

  insert into public.blocks (blocker_id, blocked_id)
  values (auth.uid(), target_user_id)
  on conflict (blocker_id, blocked_id) do nothing;

  -- A block supersedes any connection state in either direction —
  -- pending or accepted, either side the requester.
  delete from public.connections
  where (requester_id = auth.uid() and addressee_id = target_user_id)
     or (requester_id = target_user_id and addressee_id = auth.uid());
end;
$$;

create or replace function public.unblock_user(target_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from public.blocks
  where blocker_id = auth.uid() and blocked_id = target_user_id;
end;
$$;

-- ============================================================
-- 2. get_or_create_dm — reject starting a new conversation with a
-- blocked user. Reproduced in full (only defined once, in
-- 0011_direct_messages.sql) with one added check.
-- ============================================================
create or replace function public.get_or_create_dm(other_user_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  existing_id uuid;
  new_id uuid;
begin
  if other_user_id = auth.uid() then
    raise exception 'Cannot start a conversation with yourself';
  end if;

  if public.is_blocked_either_way(other_user_id) then
    raise exception 'Cannot start a conversation with this user';
  end if;

  select cp1.conversation_id into existing_id
  from public.conversation_participants cp1
  where cp1.user_id = auth.uid()
    and exists (
      select 1 from public.conversation_participants cp2
      where cp2.conversation_id = cp1.conversation_id and cp2.user_id = other_user_id
    )
    and (
      select count(*) from public.conversation_participants cp3
      where cp3.conversation_id = cp1.conversation_id
    ) = 2
  limit 1;

  if existing_id is not null then
    return existing_id;
  end if;

  insert into public.conversations default values returning id into new_id;

  insert into public.conversation_participants (conversation_id, user_id)
  values (new_id, auth.uid()), (new_id, other_user_id);

  return new_id;
end;
$$;

-- ============================================================
-- 3. messages INSERT policy — stops NEW messages into an existing
-- conversation once either party has blocked the other (old messages
-- stay readable/intact; only future sends are blocked).
--
-- conversation_participants_select_own (0011) restricts a plain
-- SELECT on that table to your own row only — so a WITH CHECK
-- subquery running under the inserting user's own RLS could never see
-- the OTHER participant's row to check them, only ever its own (which
-- is always the non-blocked case, since you can't block yourself).
-- Confirmed this empirically before shipping it: a naive inline
-- subquery here always returned zero rows regardless of an actual
-- block. Same fix as is_blocked_either_way itself — a small
-- SECURITY DEFINER helper that bypasses that RLS on purpose, scoped
-- to returning a single boolean so it can't be used to enumerate
-- conversation membership.
-- ============================================================
create or replace function public.conversation_has_blocked_participant(target_conversation_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.conversation_participants other_cp
    where other_cp.conversation_id = target_conversation_id
      and other_cp.user_id <> auth.uid()
      and public.is_blocked_either_way(other_cp.user_id)
  );
$$;

drop policy if exists "messages_insert_participant" on public.messages;
create policy "messages_insert_participant" on public.messages
  for insert with check (
    sender_id = auth.uid()
    and exists (
      select 1 from public.conversation_participants cp
      where cp.conversation_id = messages.conversation_id and cp.user_id = auth.uid()
    )
    and not public.conversation_has_blocked_participant(messages.conversation_id)
  );

-- ============================================================
-- 4. send_connection_request / respond_connection_request — reject
-- forming or accepting a connection across a block. Reproduced in
-- full (both only defined once, in 0054_connections.sql) with one
-- added check each.
-- ============================================================
create or replace function public.send_connection_request(target_user_id uuid)
returns connections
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

  if public.is_blocked_either_way(target_user_id) then
    raise exception 'You cannot connect with this user';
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

  if accept and public.is_blocked_either_way(target.requester_id) then
    raise exception 'You cannot connect with this user';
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

-- ============================================================
-- 5. blocks_with_profile — powers the "Blocked accounts" screen.
-- Same shape/security posture as connections_with_profile: the base
-- table's own blocks_select_own policy already restricts rows to the
-- blocker, but since this view is security_invoker = false (needed so
-- it can join profiles.full_name/avatar_url for someone other than
-- the caller, which profiles_select_own alone wouldn't allow), the
-- explicit WHERE below is the real enforcement, not the base table's
-- RLS.
-- ============================================================
create view public.blocks_with_profile
with (security_invoker = false)
as
select
  b.id,
  b.blocked_id,
  b.created_at,
  pr.full_name as blocked_full_name,
  pr.avatar_url as blocked_avatar_url,
  pr.year_level as blocked_year_level,
  pr.school as blocked_school
from public.blocks b
join public.profiles pr on pr.id = b.blocked_id
where b.blocker_id = auth.uid();

grant select on public.blocks_with_profile to authenticated;
