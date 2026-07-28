-- Kuo: extend the existing reports system to cover reporting a Kuo
-- itself, or an individual kuo_message — same posture as post
-- reports throughout: reporter_id trigger-overwritten, no SELECT
-- policy at all (not even for the reporter), reviewed only via the
-- Supabase dashboard. No new admin UI; reports_review (dashboard-only,
-- never granted to authenticated/anon) is extended to surface all
-- three target types in one place instead of building three separate
-- review views.
-- Run after 0024_kuo_chat_unread.sql.

alter table public.reports alter column post_id drop not null;
alter table public.reports add column community_id uuid references public.communities (id) on delete cascade;
alter table public.reports add column kuo_message_id uuid references public.kuo_messages (id) on delete cascade;

alter table public.reports add constraint reports_exactly_one_target check (
  (case when post_id is not null then 1 else 0 end)
  + (case when community_id is not null then 1 else 0 end)
  + (case when kuo_message_id is not null then 1 else 0 end) = 1
);

-- reports_insert_own ("reporter_id = auth.uid()") already covers all
-- three target types unchanged — it never referenced post_id, so
-- nothing needs to change there.

-- Column order matches 0003_open_signup_and_school.sql exactly up
-- through reporter_is_new; new columns appended after it.
-- post_id/community_id/kuo_message_id now come from LEFT JOINs
-- instead of an inner JOIN on posts, so a community/message report
-- row isn't dropped for having no post_id — existing post-report rows
-- are unaffected since post_id there is unchanged.
create or replace view public.reports_review
with (security_invoker = false)
as
select
  r.id as report_id,
  r.reason,
  r.created_at as reported_at,
  p.id as post_id,
  p.content as post_content,
  p.is_anonymous as post_is_anonymous,
  author.id as author_id,
  author.full_name as author_name,
  author.created_at as author_account_created_at,
  (author.created_at > now() - interval '48 hours') as author_is_new,
  reporter.id as reporter_id,
  reporter.full_name as reporter_name,
  (reporter.created_at > now() - interval '48 hours') as reporter_is_new,
  case
    when r.post_id is not null then 'post'
    when r.community_id is not null then 'community'
    when r.kuo_message_id is not null then 'kuo_message'
  end as target_type,
  c.id as community_id,
  c.name as community_name,
  km.id as kuo_message_id,
  km.content as kuo_message_content,
  km.sender_id as kuo_message_sender_id,
  km.sender_display_name as kuo_message_sender_name
from public.reports r
left join public.posts p on p.id = r.post_id
left join public.communities c on c.id = r.community_id
left join public.kuo_messages km on km.id = r.kuo_message_id
left join public.profiles author on author.id = coalesce(p.author_id, c.created_by, km.sender_id)
join public.profiles reporter on reporter.id = r.reporter_id
order by r.created_at desc;
