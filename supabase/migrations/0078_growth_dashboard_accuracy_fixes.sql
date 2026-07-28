-- Three accuracy bugs found in review of 0077_growth_dashboard.sql:
--
-- 1. get_weekly_funnel()'s profile_completed step only checked
--    `p.id is not null` — no time bound — so someone who finished
--    onboarding weeks after signing up was still counted in their
--    original cohort's "profile completed" step, even though every
--    other step in the same funnel is explicitly scoped to 7 days.
--    Fixed: now also requires p.created_at <= u.created_at + 7 days,
--    matching the rest of the funnel.
--
-- 2. The "returned_next_week" condition checked
--    `last_active_at >= cohort_week_start + 14 days` — that's not
--    "returned the following week" at all, it's "still active two
--    weeks after the cohort's signup week began," which both misses
--    someone who returned in week 1 and never came back since, and
--    silently drifts the whole metric's meaning away from its own
--    label. With only a single last-seen pointer (see this
--    migration's header comment in 0077), a precise "active
--    specifically during week 1" can't be computed at all — the
--    honest version is the same cumulative framing already used for
--    w1_retained in get_retention_cohorts: "last seen at or after 7
--    days post-cohort-start." Fixed the threshold to 7 days and
--    relabeled in the admin UI so it no longer claims false precision.
--
-- 3. get_safety_overview()'s bans_30d counted CURRENTLY banned
--    profiles whose banned_at falls in the last 30 days — meaning an
--    unbanned user vanishes from the count entirely (their banned_at
--    goes back to null), and a user banned twice in the window still
--    only contributes one row, since profiles.banned_at holds a
--    single current value, not a history. moderation_actions is the
--    actual append-only log of every ban_user action taken — that's
--    the correct source for "ban actions in the last 30 days." bans_total
--    stays as "currently banned" (a legitimate, different number —
--    active suspensions right now), relabeled in the UI to say so
--    explicitly instead of implying it's the same kind of count.
--
-- Run after 0077_growth_dashboard.sql.

create or replace function public.get_weekly_funnel(weeks int default 8)
returns table (
  cohort_week date,
  cohort_size int,
  profile_completed int,
  joined_kuo_7d int,
  activated_7d int,
  returned_next_week int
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
  with cohorts as (
    select
      date_trunc('week', u.created_at)::date as cw,
      u.id as user_id,
      (p.id is not null and p.created_at <= u.created_at + interval '7 days') as profile_done_7d,
      exists (
        select 1 from public.community_members cm
        where cm.user_id = u.id and cm.joined_at <= u.created_at + interval '7 days'
      ) as joined_kuo,
      exists (
        select 1 from public.posts po where po.author_id = u.id and po.created_at <= u.created_at + interval '7 days'
        union all
        select 1 from public.comments c where c.author_id = u.id and c.created_at <= u.created_at + interval '7 days'
        union all
        select 1 from public.messages m where m.sender_id = u.id and m.created_at <= u.created_at + interval '7 days'
        union all
        select 1 from public.kuo_messages km where km.sender_id = u.id and km.created_at <= u.created_at + interval '7 days'
        union all
        select 1 from public.event_interest ei where ei.user_id = u.id and ei.created_at <= u.created_at + interval '7 days'
        union all
        select 1 from public.community_members cm2
        where cm2.user_id = u.id and cm2.joined_at <= u.created_at + interval '7 days'
      ) as activated,
      -- Cumulative "still active a week or more after this cohort's
      -- signup week began" — see this migration's header comment for
      -- why 7 days (not 14) and why this can't be more precise.
      (p.last_active_at is not null and p.last_active_at >= date_trunc('week', u.created_at) + interval '7 days')
        as returned
    from auth.users u
    left join public.profiles p on p.id = u.id
    where u.created_at >= now() - (weeks || ' weeks')::interval
  )
  select
    cw,
    count(*)::int,
    count(*) filter (where profile_done_7d)::int,
    count(*) filter (where joined_kuo)::int,
    count(*) filter (where activated)::int,
    count(*) filter (where returned)::int
  from cohorts
  group by cw
  order by cw;
end;
$$;

create or replace function public.get_safety_overview()
returns table (
  pending_reports int,
  avg_pending_report_age_hours numeric,
  bans_total int,
  bans_30d int,
  blocked_relationships_total int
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
    (select count(*) from public.reports where status = 'pending')::int,
    (select round(coalesce(avg(extract(epoch from (now() - created_at)) / 3600.0), 0)::numeric, 1)
     from public.reports where status = 'pending'),
    (select count(*) from public.profiles where banned_at is not null)::int,
    (select count(*) from public.moderation_actions
     where action = 'ban_user' and created_at >= now() - interval '30 days')::int,
    (select count(*) from public.blocks)::int;
end;
$$;
