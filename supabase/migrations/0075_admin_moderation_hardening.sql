-- Four real gaps found in review of 0074_admin_moderation_dashboard.sql,
-- none caught by its own pgTAP coverage (that file only tested
-- self-unban prevention and basic admin/non-admin gating, not these
-- paths):
--
-- 1. HIGH — banned_at was only ever checked by the mobile app's own
--    layout (src/app/_layout.tsx). A banned user's existing JWT still
--    passed every RLS policy for posts/comments/DMs/kuo_messages/
--    events, since none of those policies looked at banned_at at all.
--    Fixed by adding a `not current_user_is_banned()` check to each of
--    those five insert policies, plus folding the same check into
--    current_admin_role() itself — a banned admin now loses dashboard
--    access at the same choke point every other RPC already calls
--    through.
--    Deliberately NOT fixed here: forcing an already-connected session
--    to actually disconnect. That needs the Supabase Auth Admin API
--    (auth.admin.signOut), which requires a service-role key — and
--    this whole feature's design deliberately keeps the admin
--    dashboard app free of one (see admin/AGENTS.md). Closing this
--    fully would mean a narrowly-scoped Edge Function (same shape as
--    kick-voice-participant) called from the ban RPC via pg_net, which
--    is a real follow-up, not something to fold in silently here.
--
-- 2. HIGH — admin_add_moderator()'s upsert let the sole owner submit
--    their own account with role 'moderator' and demote themselves
--    with zero owners left and no self-service recovery path (the
--    last-owner guard only existed in admin_remove_moderator). Fixed
--    by adding the same guard to admin_add_moderator, plus an advisory
--    lock in both functions so two concurrent owner-role changes can't
--    each pass the "at least one owner left" check before either
--    commits.
--
-- 3. MEDIUM — any moderator could ban an owner or another moderator
--    (admin_ban_user only checked "is the caller an admin", never
--    anything about the target). Fixed: moderators can no longer
--    target anyone already in admin_users at all; only an owner can.
--
-- 4. MEDIUM — admin_update_report_status/admin_ban_user/
--    admin_unban_user/admin_remove_moderator wrote an audit log entry
--    unconditionally, even when their UPDATE/DELETE matched zero rows
--    (e.g. a bogus/already-gone target id) — a real admin could
--    produce a misleading audit entry for an action that never
--    actually happened. Fixed by checking plpgsql's implicit FOUND
--    after each UPDATE/DELETE and raising instead of silently logging
--    a no-op. admin_add_moderator didn't need this: its INSERT already
--    fails outright on a bogus target_user_id via admin_users' own
--    foreign key to profiles.
--
-- Run after 0074_admin_moderation_dashboard.sql.

-- ============================================================
-- 1a. current_user_is_banned() + wiring into the five insert
-- policies the earlier review specifically called out (post, comment,
-- DM, kuo_message, event).
-- ============================================================
create or replace function public.current_user_is_banned()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.profiles where id = auth.uid() and banned_at is not null);
$$;

revoke execute on function public.current_user_is_banned() from public;
grant execute on function public.current_user_is_banned() to authenticated;

drop policy "posts_insert_own" on public.posts;
create policy "posts_insert_own" on public.posts
  for insert with check (
    author_id = auth.uid()
    and is_spotlight = false
    and not public.current_user_is_banned()
    and (
      posts.community_id is null
      or exists (
        select 1 from public.community_members m
        where m.community_id = posts.community_id and m.user_id = auth.uid()
      )
    )
  );

drop policy "comments_insert_own" on public.comments;
create policy "comments_insert_own" on public.comments
  for insert with check (author_id = auth.uid() and not public.current_user_is_banned());

drop policy if exists "messages_insert_participant" on public.messages;
create policy "messages_insert_participant" on public.messages
  for insert with check (
    sender_id = auth.uid()
    and not public.current_user_is_banned()
    and exists (
      select 1 from public.conversation_participants cp
      where cp.conversation_id = messages.conversation_id and cp.user_id = auth.uid()
    )
    and not public.conversation_has_blocked_participant(messages.conversation_id)
  );

drop policy if exists "kuo_messages_insert_member" on public.kuo_messages;
create policy "kuo_messages_insert_member" on public.kuo_messages
  for insert with check (
    sender_id = auth.uid()
    and not public.current_user_is_banned()
    and exists (
      select 1 from public.community_members cm
      where cm.community_id = kuo_messages.community_id and cm.user_id = auth.uid()
    )
    and exists (
      select 1 from public.kuo_channels kc
      where kc.id = kuo_messages.channel_id and kc.community_id = kuo_messages.community_id
    )
    and (
      parent_message_id is null
      or public.kuo_message_is_top_level(parent_message_id, community_id)
    )
  );

drop policy if exists "events_insert_own" on public.events;
create policy "events_insert_own" on public.events
  for insert with check (creator_id = auth.uid() and not public.current_user_is_banned());

-- ============================================================
-- 1b. current_admin_role() now also requires the caller not be
-- banned — a single choke point every admin RPC already calls
-- through, so a banned admin loses dashboard access (both read and
-- write) the same moment any of these run.
-- ============================================================
create or replace function public.current_admin_role()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select a.role
  from public.admin_users a
  join public.profiles p on p.id = a.id
  where a.id = auth.uid() and p.banned_at is null;
$$;

-- ============================================================
-- 2. admin_add_moderator(): last-owner guard + advisory lock,
-- mirrored in admin_remove_moderator() below for the same
-- concurrent-race reason.
-- ============================================================
create or replace function public.admin_add_moderator(target_user_id uuid, new_role text default 'moderator')
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if public.current_admin_role() is distinct from 'owner' then
    raise exception 'Only an owner can manage admins';
  end if;

  if new_role not in ('owner', 'moderator') then
    raise exception 'Invalid role';
  end if;

  -- Serializes concurrent owner-role changes for the rest of this
  -- transaction so two simultaneous requests can't each read "more
  -- than one owner exists" before either has committed.
  perform pg_advisory_xact_lock(hashtext('admin_users_owner_change'));

  if new_role <> 'owner'
     and (select role from public.admin_users where id = target_user_id) = 'owner'
     and (select count(*) from public.admin_users where role = 'owner') <= 1 then
    raise exception 'Cannot demote the last remaining owner';
  end if;

  insert into public.admin_users (id, role) values (target_user_id, new_role)
  on conflict (id) do update set role = excluded.role;

  insert into public.moderation_actions (actor_id, action, target_type, target_id, reason)
  values (auth.uid(), 'add_admin:' || new_role, 'user', target_user_id, null);
end;
$$;

create or replace function public.admin_remove_moderator(target_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if public.current_admin_role() is distinct from 'owner' then
    raise exception 'Only an owner can manage admins';
  end if;

  perform pg_advisory_xact_lock(hashtext('admin_users_owner_change'));

  if (select role from public.admin_users where id = target_user_id) = 'owner'
     and (select count(*) from public.admin_users where role = 'owner') <= 1 then
    raise exception 'Cannot remove the last remaining owner';
  end if;

  delete from public.admin_users where id = target_user_id;
  if not found then
    raise exception 'That account is not an admin';
  end if;

  insert into public.moderation_actions (actor_id, action, target_type, target_id, reason)
  values (auth.uid(), 'remove_admin', 'user', target_user_id, null);
end;
$$;

-- ============================================================
-- 3 & 4. admin_ban_user()/admin_unban_user(): moderators can no
-- longer target anyone already in admin_users (owner-only for that),
-- and every mutation now checks FOUND before logging.
-- admin_update_report_status() gets the same FOUND check.
-- ============================================================
create or replace function public.admin_ban_user(target_user_id uuid, reason text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  caller_role text;
begin
  caller_role := public.current_admin_role();
  if caller_role is null then
    raise exception 'Not an admin';
  end if;

  if caller_role <> 'owner' and exists (select 1 from public.admin_users where id = target_user_id) then
    raise exception 'Only an owner can act on another admin''s account';
  end if;

  perform set_config('app.admin_ban_action', 'true', true);
  update public.profiles set banned_at = now(), ban_reason = reason where id = target_user_id;
  if not found then
    raise exception 'User not found';
  end if;

  insert into public.moderation_actions (actor_id, action, target_type, target_id, reason)
  values (auth.uid(), 'ban_user', 'user', target_user_id, reason);
end;
$$;

create or replace function public.admin_unban_user(target_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  caller_role text;
begin
  caller_role := public.current_admin_role();
  if caller_role is null then
    raise exception 'Not an admin';
  end if;

  if caller_role <> 'owner' and exists (select 1 from public.admin_users where id = target_user_id) then
    raise exception 'Only an owner can act on another admin''s account';
  end if;

  perform set_config('app.admin_ban_action', 'true', true);
  update public.profiles set banned_at = null, ban_reason = null where id = target_user_id;
  if not found then
    raise exception 'User not found';
  end if;

  insert into public.moderation_actions (actor_id, action, target_type, target_id, reason)
  values (auth.uid(), 'unban_user', 'user', target_user_id, null);
end;
$$;

create or replace function public.admin_update_report_status(
  target_report_id uuid,
  new_status text,
  reason text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if public.current_admin_role() is null then
    raise exception 'Not an admin';
  end if;

  if new_status not in ('pending', 'reviewed', 'dismissed') then
    raise exception 'Invalid status';
  end if;

  update public.reports set status = new_status where id = target_report_id;
  if not found then
    raise exception 'Report not found';
  end if;

  insert into public.moderation_actions (actor_id, action, target_type, target_id, reason)
  values (auth.uid(), 'update_report_status:' || new_status, 'report', target_report_id, reason);
end;
$$;
