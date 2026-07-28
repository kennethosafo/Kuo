-- Real gap found in live testing: the admin dashboard could ban a
-- user, but had no way to ever see who's currently banned or unban
-- them again. get_reports_for_review() didn't expose whether a
-- report's target is already banned (so the "Ban user" button just
-- kept showing, with no indication anything had happened), and
-- although admin_unban_user()/an unbanUser() server action already
-- existed (0074/0075), nothing in the UI ever called it — there was
-- no banned-users list at all.
--
-- Run after 0082_shared_post_content_check_fix.sql.

-- CREATE OR REPLACE can't change a function's return type, and adding
-- target_user_banned does exactly that — drop first.
drop function public.get_reports_for_review();

create function public.get_reports_for_review()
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
  target_user_banned boolean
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
    (author.created_at > now() - interval '48 hours') as author_is_new,
    coalesce(
      (select p2.banned_at is not null
       from public.profiles p2
       where p2.id = coalesce(reported.id, author.id)),
      false
    ) as target_user_banned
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

-- Re-grant — dropping the function (required above) dropped its
-- grants with it.
revoke execute on function public.get_reports_for_review() from public;
grant execute on function public.get_reports_for_review() to authenticated;

-- Dedicated banned-users list, so an admin can actually see who's
-- suspended and lift it — the missing other half of admin_ban_user().
create or replace function public.get_banned_users()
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

  return query
  select p.id, p.full_name, p.school, p.banned_at, p.ban_reason
  from public.profiles p
  where p.banned_at is not null
  order by p.banned_at desc;
end;
$$;

revoke execute on function public.get_banned_users() from public;
grant execute on function public.get_banned_users() to authenticated;
