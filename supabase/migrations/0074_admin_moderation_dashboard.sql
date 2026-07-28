-- Moderation dashboard backend: a small admin_users allowlist plus a
-- set of SECURITY DEFINER RPCs that check it internally, so the
-- dashboard app (a separate Next.js app, not this repo's mobile app)
-- can run every privileged read/write through the CALLING ADMIN'S OWN
-- session JWT — never a service-role key. That's the whole point:
-- a SECURITY DEFINER function's RLS bypass is scoped to that
-- function's own internal queries, not to the caller's connection, so
-- a leaked admin JWT is worth only that one ordinary user's own RLS —
-- nothing like a leaked service-role key, which bypasses RLS for
-- every query on that connection, no RPC involved at all.
--
-- V1 scope, deliberately: the reports queue (all target types +
-- status, correcting reports_review's drift — it was never updated
-- for reported_user_id/status added in 0069), resolving/dismissing
-- reports, a basic user-suspend action, and an append-only audit log.
-- Content-removal actions (delete post/comment/kuo_message) are a
-- follow-up, not built here.
--
-- Run after 0073_chat_media_can_view_lint_cleanup.sql.
--
-- Every function below gets an explicit `revoke ... from public` right
-- before its `grant ... to authenticated` — Postgres grants EXECUTE to
-- PUBLIC by default on a newly created function (unlike tables), and
-- 0049_lock_down_anon_access.sql's ALTER DEFAULT PRIVILEGES rule for
-- anon turned out not to reliably cover every new function in
-- practice (confirmed empirically: anon could call
-- get_reports_for_review and reach its internal admin check before
-- this revoke was added, rather than being rejected by grants at
-- all). Explicit beats inherited here, same reasoning as 0062's
-- explicit authenticated grants.

-- ============================================================
-- 1. admin_users — deliberately NO policies at all (RLS enabled,
-- zero policies = default-deny for every command, including SELECT
-- of your own row). Every read/write goes through a SECURITY DEFINER
-- RPC below instead. No self-service promotion path exists anywhere
-- in this migration: the first owner has to be inserted manually
-- (dashboard SQL editor, as the project owner) — see this migration's
-- deploy notes. After that, admin_add_moderator/admin_remove_moderator
-- (owner-only) are the only way the table changes.
-- ============================================================
create table public.admin_users (
  id uuid primary key references public.profiles (id) on delete cascade,
  role text not null check (role in ('owner', 'moderator')),
  created_at timestamptz not null default now()
);

alter table public.admin_users enable row level security;

-- ============================================================
-- 2. moderation_actions — append-only audit log. Same no-policy
-- posture as admin_users: nothing reads or writes this table directly,
-- only get_moderation_log() (read) and the action RPCs below (insert,
-- via SECURITY DEFINER). No RPC in this migration ever updates or
-- deletes a row here — that's a convention, not a grant-level
-- restriction, exactly like every other audit trail in this schema.
-- ============================================================
create table public.moderation_actions (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid not null references public.profiles (id) on delete set null,
  action text not null,
  target_type text not null,
  target_id uuid,
  reason text,
  created_at timestamptz not null default now()
);

alter table public.moderation_actions enable row level security;

-- ============================================================
-- 3. profiles.banned_at/ban_reason — a banned user is blocked from
-- using the mobile app (see auth-context.tsx/​_layout.tsx), not
-- deleted or signed out server-side. Guarded the same way is_official
-- is (0060_guard_is_official.sql): profiles_update_own has no
-- column-level restriction, so without this trigger a banned user
-- could simply .update({ banned_at: null }) their own row and lift
-- their own ban. Unlike is_official (which has no legitimate
-- authenticated-session write path at all), admin_ban_user/
-- admin_unban_user DO need to write these columns from an admin's own
-- authenticated session — so the guard uses a session-local flag
-- (set_config(..., true), transaction-scoped, never leaks across
-- pooled connections) as the one legitimate bypass, in addition to
-- is_official's existing non-authenticated-role exemption for direct
-- dashboard/service-role edits.
-- ============================================================
alter table public.profiles add column banned_at timestamptz;
alter table public.profiles add column ban_reason text;

create or replace function public.guard_profiles_ban_fields()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if (new.banned_at is distinct from old.banned_at or new.ban_reason is distinct from old.ban_reason)
     and auth.role() = 'authenticated'
     and coalesce(current_setting('app.admin_ban_action', true), '') <> 'true' then
    new.banned_at := old.banned_at;
    new.ban_reason := old.ban_reason;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_guard_profiles_ban_fields on public.profiles;
create trigger trg_guard_profiles_ban_fields
  before update on public.profiles
  for each row
  execute function public.guard_profiles_ban_fields();

-- ============================================================
-- 4. current_admin_role() — the one place "is this caller an admin,
-- and what role" is decided. Every RPC below calls this instead of
-- re-implementing the admin_users lookup, and the dashboard app calls
-- it directly (via the admin's own session) right after login to
-- decide whether to grant access at all.
-- ============================================================
create or replace function public.current_admin_role()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select role from public.admin_users where id = auth.uid();
$$;

revoke execute on function public.current_admin_role() from public;
grant execute on function public.current_admin_role() to authenticated;

-- ============================================================
-- 5. get_reports_for_review() — supersedes reports_review (dropped
-- below): that view was never updated for reported_user_id/status
-- (added in 0069_report_status_and_user_reports.sql), so it silently
-- couldn't show a whole target type or any report's status. Same join
-- shape as reports_review, extended with status and the 'user' target
-- type, callable by moderator or owner.
-- ============================================================
drop view if exists public.reports_review;

create or replace function public.get_reports_for_review()
returns table (
  report_id uuid,
  reason text,
  status text,
  reported_at timestamptz,
  reporter_id uuid,
  reporter_name text,
  reporter_is_new boolean,
  target_type text,
  post_id uuid,
  post_content text,
  post_is_anonymous boolean,
  community_id uuid,
  community_name text,
  kuo_message_id uuid,
  kuo_message_content text,
  kuo_message_sender_id uuid,
  kuo_message_sender_name text,
  event_id uuid,
  event_title text,
  event_creator_id uuid,
  reported_user_id uuid,
  reported_user_name text,
  author_id uuid,
  author_name text,
  author_account_created_at timestamptz,
  author_is_new boolean
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if public.current_admin_role() is null then
    raise exception 'Not an admin';
  end if;

  return query
  select
    r.id as report_id,
    r.reason,
    r.status,
    r.created_at as reported_at,
    reporter.id as reporter_id,
    reporter.full_name as reporter_name,
    (reporter.created_at > now() - interval '48 hours') as reporter_is_new,
    case
      when r.post_id is not null then 'post'
      when r.community_id is not null then 'community'
      when r.kuo_message_id is not null then 'kuo_message'
      when r.event_id is not null then 'event'
      when r.reported_user_id is not null then 'user'
    end as target_type,
    p.id as post_id,
    p.content as post_content,
    p.is_anonymous as post_is_anonymous,
    c.id as community_id,
    c.name as community_name,
    km.id as kuo_message_id,
    km.content as kuo_message_content,
    km.sender_id as kuo_message_sender_id,
    km.sender_display_name as kuo_message_sender_name,
    ev.id as event_id,
    ev.title as event_title,
    ev.creator_id as event_creator_id,
    reported.id as reported_user_id,
    reported.full_name as reported_user_name,
    author.id as author_id,
    author.full_name as author_name,
    author.created_at as author_account_created_at,
    (author.created_at > now() - interval '48 hours') as author_is_new
  from public.reports r
  left join public.posts p on p.id = r.post_id
  left join public.communities c on c.id = r.community_id
  left join public.kuo_messages km on km.id = r.kuo_message_id
  left join public.events ev on ev.id = r.event_id
  left join public.profiles reported on reported.id = r.reported_user_id
  left join public.profiles author
    on author.id = coalesce(p.author_id, c.created_by, km.sender_id, ev.creator_id)
  join public.profiles reporter on reporter.id = r.reporter_id
  order by r.created_at desc;
end;
$$;

revoke execute on function public.get_reports_for_review() from public;
grant execute on function public.get_reports_for_review() to authenticated;

-- ============================================================
-- 6. admin_update_report_status() — moderator or owner.
-- ============================================================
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

  insert into public.moderation_actions (actor_id, action, target_type, target_id, reason)
  values (auth.uid(), 'update_report_status:' || new_status, 'report', target_report_id, reason);
end;
$$;

revoke execute on function public.admin_update_report_status(uuid, text, text) from public;
grant execute on function public.admin_update_report_status(uuid, text, text) to authenticated;

-- ============================================================
-- 7. admin_ban_user() / admin_unban_user() — moderator or owner.
-- Blocks app usage client-side (banned_at checked at profile-fetch
-- time), does not force-revoke an already-active session — same
-- "best-effort, documented gap" posture as kick-voice-participant.
-- ============================================================
create or replace function public.admin_ban_user(target_user_id uuid, reason text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if public.current_admin_role() is null then
    raise exception 'Not an admin';
  end if;

  perform set_config('app.admin_ban_action', 'true', true);
  update public.profiles set banned_at = now(), ban_reason = reason where id = target_user_id;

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
begin
  if public.current_admin_role() is null then
    raise exception 'Not an admin';
  end if;

  perform set_config('app.admin_ban_action', 'true', true);
  update public.profiles set banned_at = null, ban_reason = null where id = target_user_id;

  insert into public.moderation_actions (actor_id, action, target_type, target_id, reason)
  values (auth.uid(), 'unban_user', 'user', target_user_id, null);
end;
$$;

revoke execute on function public.admin_ban_user(uuid, text) from public;
revoke execute on function public.admin_unban_user(uuid) from public;
grant execute on function public.admin_ban_user(uuid, text) to authenticated;
grant execute on function public.admin_unban_user(uuid) to authenticated;

-- ============================================================
-- 8. admin_add_moderator() / admin_remove_moderator() — owner-only.
-- The last remaining owner can never be removed through this RPC
-- (would permanently lock everyone out of admin_users, with no
-- self-service recovery path by design) — that one situation needs a
-- manual dashboard edit, same as bootstrapping the first owner did.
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

  if (select role from public.admin_users where id = target_user_id) = 'owner'
     and (select count(*) from public.admin_users where role = 'owner') <= 1 then
    raise exception 'Cannot remove the last remaining owner';
  end if;

  delete from public.admin_users where id = target_user_id;

  insert into public.moderation_actions (actor_id, action, target_type, target_id, reason)
  values (auth.uid(), 'remove_admin', 'user', target_user_id, null);
end;
$$;

revoke execute on function public.admin_add_moderator(uuid, text) from public;
revoke execute on function public.admin_remove_moderator(uuid) from public;
grant execute on function public.admin_add_moderator(uuid, text) to authenticated;
grant execute on function public.admin_remove_moderator(uuid) to authenticated;

-- ============================================================
-- 8b. get_admin_users() — owner-only listing, so the dashboard's
-- moderators page has something to render. find_user_id_by_email() is
-- how an owner turns "add this person" into the uuid
-- admin_add_moderator actually needs — profiles has no email column
-- (email lives in auth.users, deliberately never exposed elsewhere in
-- this schema), so this is the one narrow, owner-gated read of it.
-- ============================================================
create or replace function public.get_admin_users()
returns table (id uuid, full_name text, role text, created_at timestamptz)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if public.current_admin_role() is distinct from 'owner' then
    raise exception 'Only an owner can manage admins';
  end if;

  return query
  select a.id, p.full_name, a.role, a.created_at
  from public.admin_users a
  join public.profiles p on p.id = a.id
  order by a.created_at asc;
end;
$$;

create or replace function public.find_user_id_by_email(target_email text)
returns uuid
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  found_id uuid;
begin
  if public.current_admin_role() is distinct from 'owner' then
    raise exception 'Only an owner can manage admins';
  end if;

  select id into found_id from auth.users where email = target_email;
  return found_id;
end;
$$;

revoke execute on function public.get_admin_users() from public;
revoke execute on function public.find_user_id_by_email(text) from public;
grant execute on function public.get_admin_users() to authenticated;
grant execute on function public.find_user_id_by_email(text) to authenticated;

-- ============================================================
-- 9. get_moderation_log() — moderator or owner.
-- ============================================================
create or replace function public.get_moderation_log()
returns table (
  id uuid,
  actor_id uuid,
  actor_name text,
  action text,
  target_type text,
  target_id uuid,
  reason text,
  created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if public.current_admin_role() is null then
    raise exception 'Not an admin';
  end if;

  return query
  select m.id, m.actor_id, actor.full_name as actor_name, m.action, m.target_type, m.target_id, m.reason, m.created_at
  from public.moderation_actions m
  left join public.profiles actor on actor.id = m.actor_id
  order by m.created_at desc;
end;
$$;

revoke execute on function public.get_moderation_log() from public;
grant execute on function public.get_moderation_log() to authenticated;
