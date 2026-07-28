-- Report queue upgrades, from the same security-audit pass that
-- produced 0091_admin_content_removal.sql:
--
-- 1. get_reports_for_review() now also returns the reported content's
--    media (media_url/media_type, appended at the end — every column
--    the dashboard already consumes keeps its name, order, and type).
--    A report whose reason is "illegal image" was previously just
--    text on a screen; the moderator couldn't see the image without
--    leaving the dashboard and hand-querying the database. Sources:
--    posts.image_url and events.photo_url (both full URLs into PUBLIC
--    storage buckets, renderable directly) and kuo_messages.media_path
--    /media_type (a path in the PRIVATE chat-media bucket — surfaced
--    so the moderator at least knows media exists and of what type;
--    the dashboard can't render it without bucket membership, which
--    is a documented limitation, not something to fix by making the
--    bucket public).
--
-- 2. get_reports_for_review() gains status_filter / page_limit /
--    page_offset — the queue was an unbounded full-table scan ordered
--    newest-first, fine at MVP volume and steadily worse after, and
--    the dashboard's new status tabs + pagination need server-side
--    filtering (fetching every report ever and filtering in the
--    browser would move the same unbounded read to the client).
--
-- 3. get_banned_users() and get_moderation_log() get the same LIMIT
--    treatment (page_limit with a default) — both were unbounded.
--    page_offset is deliberately omitted there: the dashboard pages
--    neither today, and a defaulted parameter keeps every existing
--    zero-argument call working unchanged.
--
-- Changing any of these signatures requires DROP first: CREATE OR
-- REPLACE can't change a return type, and adding parameters would
-- create an ambiguous overload alongside the old zero-arg function
-- rather than replacing it (0083 already established this pattern
-- for get_reports_for_review). Dropping drops the grants too, so
-- each function gets its revoke-from-public / grant-to-authenticated
-- pair re-issued, same as 0083 did.
--
-- Run after 0091_admin_content_removal.sql.

-- ============================================================
-- 1 & 2. get_reports_for_review() — media columns + filter/pagination.
-- ============================================================
drop function public.get_reports_for_review();

create function public.get_reports_for_review(
  status_filter text default null,
  page_limit int default 50,
  page_offset int default 0
)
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
  author_is_new boolean,
  target_user_banned boolean,
  media_url text,
  media_type text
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

  if status_filter is not null and status_filter not in ('pending', 'reviewed', 'dismissed') then
    raise exception 'Invalid status filter';
  end if;

  if page_limit < 1 or page_limit > 200 then
    raise exception 'Invalid page limit';
  end if;

  if page_offset < 0 then
    raise exception 'Invalid page offset';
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
    (author.created_at > now() - interval '48 hours') as author_is_new,
    coalesce(
      (select p2.banned_at is not null
       from public.profiles p2
       where p2.id = coalesce(reported.id, author.id)),
      false
    ) as target_user_banned,
    coalesce(p.image_url, km.media_path, ev.photo_url) as media_url,
    km.media_type as media_type
  from public.reports r
  left join public.posts p on p.id = r.post_id
  left join public.communities c on c.id = r.community_id
  left join public.kuo_messages km on km.id = r.kuo_message_id
  left join public.events ev on ev.id = r.event_id
  left join public.profiles reported on reported.id = r.reported_user_id
  left join public.profiles author
    on author.id = coalesce(p.author_id, c.created_by, km.sender_id, ev.creator_id)
  join public.profiles reporter on reporter.id = r.reporter_id
  where status_filter is null or r.status = status_filter
  order by r.created_at desc, r.id desc
  limit page_limit offset page_offset;
end;
$$;

-- Re-grant — dropping the function (required above) dropped its
-- grants with it.
revoke execute on function public.get_reports_for_review(text, int, int) from public;
grant execute on function public.get_reports_for_review(text, int, int) to authenticated;

-- ============================================================
-- 3. get_banned_users() / get_moderation_log() — bounded, same
-- return shape, defaulted parameter so existing calls still work.
-- ============================================================
drop function public.get_banned_users();

create function public.get_banned_users(page_limit int default 50)
returns table (
  id uuid,
  full_name text,
  school text,
  banned_at timestamptz,
  ban_reason text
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

  if page_limit < 1 or page_limit > 200 then
    raise exception 'Invalid page limit';
  end if;

  return query
  select p.id, p.full_name, p.school, p.banned_at, p.ban_reason
  from public.profiles p
  where p.banned_at is not null
  order by p.banned_at desc
  limit page_limit;
end;
$$;

revoke execute on function public.get_banned_users(int) from public;
grant execute on function public.get_banned_users(int) to authenticated;

drop function public.get_moderation_log();

create function public.get_moderation_log(page_limit int default 100)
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

  if page_limit < 1 or page_limit > 500 then
    raise exception 'Invalid page limit';
  end if;

  return query
  select m.id, m.actor_id, actor.full_name as actor_name, m.action, m.target_type, m.target_id, m.reason, m.created_at
  from public.moderation_actions m
  left join public.profiles actor on actor.id = m.actor_id
  order by m.created_at desc
  limit page_limit;
end;
$$;

revoke execute on function public.get_moderation_log(int) from public;
grant execute on function public.get_moderation_log(int) to authenticated;
