-- "Report-status updates" + reporting a person directly (the one
-- report target type that didn't exist yet — profiles-search-block-
-- report parity). Two independent additions to the existing `reports`
-- table (0002_bookmarks_and_reports.sql, extended by 0025_kuo_reports.sql):
--
-- 1. reported_user_id — a fifth target type alongside post/community/
--    kuo_message/event, same "exactly one target" shape.
-- 2. status — reports had no status at all before this; a moderator
--    can set it via the dashboard (reports_review, 0003/0025/0061),
--    and the reporter can now see (only) their own report's status
--    through a new reporter-scoped view.
--
-- Run after 0068_muted_phrases.sql.

alter table public.reports add column reported_user_id uuid references public.profiles (id) on delete cascade;
alter table public.reports add column status text not null default 'pending'
  check (status in ('pending', 'reviewed', 'dismissed'));

alter table public.reports drop constraint reports_exactly_one_target;
alter table public.reports add constraint reports_exactly_one_target check (
  (case when post_id is not null then 1 else 0 end)
  + (case when community_id is not null then 1 else 0 end)
  + (case when kuo_message_id is not null then 1 else 0 end)
  + (case when event_id is not null then 1 else 0 end)
  + (case when reported_user_id is not null then 1 else 0 end) = 1
);

-- A reporter can never report themselves — same self-target guard
-- every other person-targeting RPC in this schema has (blocks,
-- connections, DMs).
alter table public.reports add constraint reports_not_self_reported
  check (reported_user_id is null or reported_user_id <> reporter_id);

-- Reporter-scoped read of their own reports — deliberately a NEW,
-- separate view rather than loosening reports_review (the
-- dashboard-only queue, 0061/0063 just finished locking that down
-- after finding it leaked to every authenticated user). This one is
-- safe to expose broadly because its own WHERE clause is the entire
-- security boundary: reporter_id = auth.uid(), nothing else. No
-- moderator-only fields (no reference to reports_review) are exposed.
create view public.my_reports
with (security_invoker = false)
as
select
  r.id,
  r.reason,
  r.status,
  r.created_at,
  case
    when r.post_id is not null then 'post'
    when r.community_id is not null then 'community'
    when r.kuo_message_id is not null then 'kuo_message'
    when r.event_id is not null then 'event'
    when r.reported_user_id is not null then 'user'
  end as target_type,
  coalesce(
    left(p.content, 80),
    c.name,
    left(km.content, 80),
    e.title,
    reported.full_name
  ) as target_summary
from public.reports r
left join public.posts p on p.id = r.post_id
left join public.communities c on c.id = r.community_id
left join public.kuo_messages km on km.id = r.kuo_message_id
left join public.events e on e.id = r.event_id
left join public.profiles reported on reported.id = r.reported_user_id
where r.reporter_id = auth.uid()
order by r.created_at desc;

grant select on public.my_reports to authenticated;
