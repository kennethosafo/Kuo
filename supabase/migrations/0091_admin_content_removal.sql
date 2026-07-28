-- Admin content removal — the follow-up 0074 explicitly deferred
-- ("Content-removal actions (delete post/comment/kuo_message) are a
-- follow-up, not built here"), now built. Until this migration the
-- dashboard could ban a user but could not remove ANY of their
-- content: a moderator reviewing a report of, say, a harassing post
-- had no action available that actually took the post down — the
-- report could be marked reviewed and the author banned, but the
-- content itself stayed live in everyone's feed.
--
-- The four RPCs below (post/comment/kuo_message/event) close that.
-- Each is SECURITY DEFINER gated on current_admin_role() — exactly
-- the same choke point every other admin RPC already uses — so the
-- dashboard keeps its no-service-role-key posture (see
-- admin/AGENTS.md): everything runs through the calling admin's own
-- session JWT, and a leaked admin JWT is still worth only that one
-- ordinary user's own RLS.
--
-- Two deliberate design points:
--
--   - These are hard DELETEs, not a "removed but kept" tombstone.
--     Every target table already cascades its dependents (comments/
--     likes/shares/reports on posts, replies on kuo_messages,
--     interest/reports on events — all ON DELETE CASCADE), so one
--     delete fully removes the content and everything hanging off
--     it, including the reports that brought it to the queue. The
--     moderation_actions audit row below is the durable record that
--     the content ever existed and who removed it; target_id keeps
--     pointing at the (now gone) row, same as every other audit
--     entry whose target was later deleted.
--
--   - Like 0075's hardening, the audit entry is only written when
--     the DELETE actually matched a row — FOUND is checked first, so
--     a bogus or already-removed target raises instead of logging a
--     no-op that never happened.
--
-- No ownership checks beyond the admin gate: that's the entire point
-- of these RPCs (an admin can remove ANYONE's content), unlike the
-- author-only delete_post/delete_event in
-- 0089_delete_post_unlike_delete_event_rpcs.sql, which stay as the
-- self-service path.
--
-- Every function gets an explicit `revoke ... from public` right
-- before its `grant ... to authenticated`, same reasoning as 0074:
-- Postgres grants EXECUTE to PUBLIC by default on a newly created
-- function, and explicit beats inherited.
--
-- Run after 0090_anonymous_media_deanonymization.sql.

-- ============================================================
-- admin_delete_post() — moderator or owner.
-- ============================================================
create or replace function public.admin_delete_post(target uuid, reason text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if public.current_admin_role() is null then
    raise exception 'Not an admin';
  end if;

  delete from public.posts where id = target;
  if not found then
    raise exception 'Post not found';
  end if;

  insert into public.moderation_actions (actor_id, action, target_type, target_id, reason)
  values (auth.uid(), 'delete_post', 'post', target, reason);
end;
$$;

revoke execute on function public.admin_delete_post(uuid, text) from public;
grant execute on function public.admin_delete_post(uuid, text) to authenticated;

-- ============================================================
-- admin_delete_comment() — moderator or owner.
-- ============================================================
create or replace function public.admin_delete_comment(target uuid, reason text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if public.current_admin_role() is null then
    raise exception 'Not an admin';
  end if;

  delete from public.comments where id = target;
  if not found then
    raise exception 'Comment not found';
  end if;

  insert into public.moderation_actions (actor_id, action, target_type, target_id, reason)
  values (auth.uid(), 'delete_comment', 'comment', target, reason);
end;
$$;

revoke execute on function public.admin_delete_comment(uuid, text) from public;
grant execute on function public.admin_delete_comment(uuid, text) to authenticated;

-- ============================================================
-- admin_delete_kuo_message() — moderator or owner.
-- ============================================================
create or replace function public.admin_delete_kuo_message(target uuid, reason text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if public.current_admin_role() is null then
    raise exception 'Not an admin';
  end if;

  delete from public.kuo_messages where id = target;
  if not found then
    raise exception 'Kuo message not found';
  end if;

  insert into public.moderation_actions (actor_id, action, target_type, target_id, reason)
  values (auth.uid(), 'delete_kuo_message', 'kuo_message', target, reason);
end;
$$;

revoke execute on function public.admin_delete_kuo_message(uuid, text) from public;
grant execute on function public.admin_delete_kuo_message(uuid, text) to authenticated;

-- ============================================================
-- admin_delete_event() — moderator or owner.
-- ============================================================
create or replace function public.admin_delete_event(target uuid, reason text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if public.current_admin_role() is null then
    raise exception 'Not an admin';
  end if;

  delete from public.events where id = target;
  if not found then
    raise exception 'Event not found';
  end if;

  insert into public.moderation_actions (actor_id, action, target_type, target_id, reason)
  values (auth.uid(), 'delete_event', 'event', target, reason);
end;
$$;

revoke execute on function public.admin_delete_event(uuid, text) from public;
grant execute on function public.admin_delete_event(uuid, text) to authenticated;
