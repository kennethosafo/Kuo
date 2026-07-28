-- Extends the ban enforcement from 0075 (which deliberately scoped to
-- five insert paths: post/comment/DM/kuo_message/event) to the rest of
-- the "creates new content, extends reach, or acts on shared state"
-- surface: stories, likes, shares, poll votes, event interest,
-- creating/joining a Kuo, editing a Kuo's shared info, creating a
-- channel, sending/accepting connection requests, starting a new DM
-- conversation, joining a voice channel, and the community-management
-- RPCs (kick/role-change/regenerate-invite) in case a banned account
-- still holds owner/admin somewhere.
--
-- Deliberately LEFT ALLOWED, decided on purpose rather than by
-- omission:
--   - Deleting your own content (posts/comments/stories/likes/shares/
--     event_interest) and leaving a Kuo (community_members_delete_own)
--     — pure cleanup, net-negative for nobody, no reason to trap a
--     banned account inside content or communities it wants to leave.
--   - Reporting content or another user — pro-social, a banned
--     account's report of genuine abuse is still worth having.
--   - Private, non-broadcast preferences: bookmarks, blocks, muted
--     phrases, notification mutes, marking a DM/Kuo message/
--     notification/channel as read, rejecting a connection request
--     you don't want, unfriending (remove_connection), leaving a
--     voice channel. None of these put anything in front of another
--     user that wasn't already there.
--   - Editing your own profile (bio/avatar/cover/display prefs) — not
--     a broadcast/abuse vector the way posting is; already has its
--     own targeted guards (is_official, banned_at itself) against the
--     genuinely dangerous columns.
--   - Storage uploads (post-images, avatars, voice-notes, etc.) are
--     intentionally untouched: they're inert without a DB row
--     pointing at them, and every DB row that would reference a new
--     upload is now itself blocked, so an orphaned upload nobody can
--     ever see isn't a real exposure. Revisit only if that stops being
--     true.
--
-- Run after 0075_admin_moderation_hardening.sql.

-- ============================================================
-- Simple insert policies: same shape as 0075's five, just adding
-- `and not public.current_user_is_banned()` to each WITH CHECK.
-- ============================================================
drop policy "stories_insert_own" on public.stories;
create policy "stories_insert_own" on public.stories
  for insert with check (author_id = auth.uid() and not public.current_user_is_banned());

drop policy "likes_insert_own" on public.likes;
create policy "likes_insert_own" on public.likes
  for insert with check (user_id = auth.uid() and not public.current_user_is_banned());

drop policy "shares_insert_own" on public.shares;
create policy "shares_insert_own" on public.shares
  for insert with check (user_id = auth.uid() and not public.current_user_is_banned());

drop policy "poll_votes_insert_own" on public.poll_votes;
create policy "poll_votes_insert_own" on public.poll_votes
  for insert with check (user_id = auth.uid() and not public.current_user_is_banned());

drop policy if exists "event_interest_insert_own" on public.event_interest;
create policy "event_interest_insert_own" on public.event_interest
  for insert with check (user_id = auth.uid() and not public.current_user_is_banned());

drop policy "communities_insert_own" on public.communities;
create policy "communities_insert_own" on public.communities
  for insert with check (created_by = auth.uid() and not public.current_user_is_banned());

-- Covers joining a public Kuo directly; join_kuo_by_invite_code below
-- (the private-Kuo/invite-link path) needs its own check since it
-- writes via a SECURITY DEFINER function, not this policy.
drop policy "community_members_insert_own" on public.community_members;
create policy "community_members_insert_own" on public.community_members
  for insert with check (user_id = auth.uid() and not public.current_user_is_banned());

drop policy if exists "kuo_channels_insert_admin" on public.kuo_channels;
create policy "kuo_channels_insert_admin" on public.kuo_channels
  for insert with check (
    not public.current_user_is_banned()
    and exists (
      select 1 from public.community_members cm
      where cm.community_id = kuo_channels.community_id and cm.user_id = auth.uid() and cm.role in ('owner', 'admin')
    )
  );

drop policy if exists "communities_update_owner_admin" on public.communities;
create policy "communities_update_owner_admin" on public.communities
  for update using (
    exists (
      select 1 from public.community_members m
      where m.community_id = communities.id and m.user_id = auth.uid() and m.role in ('owner', 'admin')
    )
  ) with check (
    not public.current_user_is_banned()
    and exists (
      select 1 from public.community_members m
      where m.community_id = communities.id and m.user_id = auth.uid() and m.role in ('owner', 'admin')
    )
  );

-- ============================================================
-- RPCs: each gets a ban check added, reproduced in full since
-- CREATE OR REPLACE FUNCTION needs the whole body.
-- ============================================================

-- join_kuo_by_invite_code: the private-Kuo/invite-link join path.
create or replace function public.join_kuo_by_invite_code(target_code text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  target_id uuid;
begin
  if public.current_user_is_banned() then
    raise exception 'Banned accounts cannot join a Kuo';
  end if;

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

-- regenerate_kuo_invite_code (as fixed in 0071 — extensions-qualified
-- gen_random_bytes), now also banned-gated.
create or replace function public.regenerate_kuo_invite_code(target_community_id uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  new_code text;
begin
  if public.current_user_is_banned() then
    raise exception 'Banned accounts cannot regenerate an invite link';
  end if;

  if not exists (
    select 1 from public.community_members m
    where m.community_id = target_community_id and m.user_id = auth.uid() and m.role in ('owner', 'admin')
  ) then
    raise exception 'Only the owner or an admin can regenerate the invite link';
  end if;

  new_code := encode(extensions.gen_random_bytes(6), 'hex');
  update public.communities set invite_code = new_code where id = target_community_id;

  return new_code;
end;
$$;

-- kick_community_member / set_community_member_role (as built in
-- 0072), now also banned-gated — a banned account keeping owner/admin
-- somewhere shouldn't be able to exercise that power either.
create or replace function public.kick_community_member(target_community_id uuid, target_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if public.current_user_is_banned() then
    raise exception 'Banned accounts cannot remove members';
  end if;

  if not exists (
    select 1 from public.community_members m
    where m.community_id = target_community_id and m.user_id = auth.uid() and m.role in ('owner', 'admin')
  ) then
    raise exception 'Only the owner or an admin can remove members';
  end if;

  if not exists (
    select 1 from public.community_members m
    where m.community_id = target_community_id and m.user_id = target_user_id and m.role = 'member'
  ) then
    raise exception 'Can only remove a member';
  end if;

  delete from public.community_members
  where community_id = target_community_id and user_id = target_user_id;
end;
$$;

create or replace function public.set_community_member_role(
  target_community_id uuid,
  target_user_id uuid,
  new_role text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if public.current_user_is_banned() then
    raise exception 'Banned accounts cannot change member roles';
  end if;

  if new_role not in ('admin', 'member') then
    raise exception 'Invalid role';
  end if;

  if not exists (
    select 1 from public.community_members m
    where m.community_id = target_community_id and m.user_id = auth.uid() and m.role = 'owner'
  ) then
    raise exception 'Only the owner can change member roles';
  end if;

  if not exists (
    select 1 from public.community_members m
    where m.community_id = target_community_id and m.user_id = target_user_id and m.role <> 'owner'
  ) then
    raise exception 'Cannot change that member''s role';
  end if;

  update public.community_members set role = new_role
  where community_id = target_community_id and user_id = target_user_id;
end;
$$;

-- get_or_create_dm: only the "start a brand new conversation" branch
-- is blocked — reopening an existing conversation you're already in
-- stays allowed, same as reading it always was.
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

  if public.current_user_is_banned() then
    raise exception 'Banned accounts cannot start a new conversation';
  end if;

  insert into public.conversations default values returning id into new_id;

  insert into public.conversation_participants (conversation_id, user_id)
  values (new_id, auth.uid()), (new_id, other_user_id);

  return new_id;
end;
$$;

-- send_connection_request / respond_connection_request: both blocked
-- outright for a banned caller — sending is obviously "new reach",
-- and responding (accept OR decline) still writes to a shared
-- connections row; a banned account can still leave an unwanted
-- request pending, or the other person can cancel it via
-- remove_connection, which stays allowed as cleanup.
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
  if public.current_user_is_banned() then
    raise exception 'Banned accounts cannot send connection requests';
  end if;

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
  if public.current_user_is_banned() then
    raise exception 'Banned accounts cannot respond to connection requests';
  end if;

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

-- join_voice_channel: real-time participation with others, blocked
-- outright. leave_voice_channel stays untouched (cleanup).
create or replace function public.join_voice_channel(target_channel_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  ch record;
begin
  if public.current_user_is_banned() then
    raise exception 'Banned accounts cannot join a voice channel';
  end if;

  select id, community_id, type into ch
    from public.kuo_channels
    where id = target_channel_id;

  if not found then
    raise exception 'Channel not found';
  end if;

  if ch.type is distinct from 'voice' then
    raise exception 'Not a voice channel';
  end if;

  if not exists (
    select 1 from public.community_members cm
    where cm.community_id = ch.community_id and cm.user_id = auth.uid()
  ) then
    raise exception 'Not a member of this Kuo';
  end if;

  update public.voice_channel_sessions
  set left_at = now()
  where user_id = auth.uid() and left_at is null;

  insert into public.voice_channel_sessions (channel_id, user_id)
  values (target_channel_id, auth.uid());
end;
$$;
