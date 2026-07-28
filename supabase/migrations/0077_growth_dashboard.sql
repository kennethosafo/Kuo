-- Growth analytics backend for the admin dashboard's new Growth
-- section. Same posture as everything else in admin/: SECURITY
-- DEFINER RPCs gated on current_admin_role(), read-only, returning
-- aggregate counts/rates — never a raw per-user row, never anything a
-- moderation view wouldn't already need to expose.
--
-- Read this before trusting any number below at face value —
-- everything here is built from data this schema already collects for
-- other reasons, not a purpose-built analytics event log, which means
-- some of it is an honest approximation rather than a precise measure:
--
--   - "Signup" = auth.users.created_at. "Profile completed" =
--     profiles.created_at (complete-profile.tsx inserts that row the
--     moment someone finishes onboarding — someone who abandoned
--     onboarding has a users row and no profiles row, which the funnel
--     below correctly shows as a drop-off).
--   - DAU/WAU/MAU/retention all key off profiles.last_active_at, which
--     is a single "most recently seen" pointer (bumped every 60s while
--     the app is foregrounded — see auth-context.tsx), not a full
--     activity log. That means: DAU/WAU/MAU "right now" are exact, but
--     there is no historical day-by-day trend line for them — you
--     cannot ask "what was DAU on a date three weeks ago" from a
--     column that only ever holds the latest timestamp. Retention
--     below is computed the only way this data allows: "still active
--     at or after N days post-signup," a cumulative/any-time-since
--     measure, not "came back specifically on day N." Building a true
--     historical DAU trend or precise single-day retention would need
--     a new activity-log table capturing each active day going
--     forward — a real follow-up, not something to fake here.
--   - Event "reminder-to-attendance conversion" is NOT implemented
--     anywhere in this migration: there is no reminder-send log and no
--     attendance/check-in concept in this schema at all, only an
--     "interested" toggle (event_interest). Fabricating a conversion
--     number would be worse than omitting it.
--   - "Invites redeemed" is approximated as joins into a *private*
--     Kuo, since that's documented elsewhere in this schema as the
--     only way in (see 0033_kuo_privacy_and_invites.sql). "Invites
--     created" isn't separately logged — only the community's current
--     invite_code is stored, not a history of regenerations — so it's
--     omitted rather than guessed at.
--
-- Every function is LANGUAGE PLPGSQL, not SQL, specifically so it can
-- check current_admin_role() and RAISE before returning anything —
-- that check is the actual authorization boundary (grants alone don't
-- distinguish an admin from any other signed-in Kuo user).
--
-- Run after 0076_ban_scope_extension.sql.

-- ============================================================
-- 1. get_signup_trend() — weekly signups vs. profile completions,
-- side by side, over the requested window.
-- ============================================================
create or replace function public.get_signup_trend(weeks int default 12)
returns table (week_start date, signups int, profiles_completed int)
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
  with weeks_series as (
    select generate_series(
      date_trunc('week', now() - (weeks || ' weeks')::interval),
      date_trunc('week', now()),
      interval '1 week'
    )::date as ws
  )
  select
    ws.ws,
    coalesce((select count(*) from auth.users u where date_trunc('week', u.created_at)::date = ws.ws), 0)::int,
    coalesce((select count(*) from public.profiles p where date_trunc('week', p.created_at)::date = ws.ws), 0)::int
  from weeks_series ws
  order by ws.ws;
end;
$$;

-- ============================================================
-- 2. get_weekly_funnel() — the core requested view: for each weekly
-- SIGNUP cohort, how many made it through each step, all evaluated
-- within a 7-day window of that user's own signup (matching the
-- "Activation" definition: join a Kuo, post, reply, RSVP to an event,
-- or DM someone, within 7 days) — except returned_next_week, which by
-- definition looks at the week after.
-- ============================================================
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
      (p.id is not null) as has_profile,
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
      (p.last_active_at is not null and p.last_active_at >= date_trunc('week', u.created_at) + interval '14 days')
        as returned
    from auth.users u
    left join public.profiles p on p.id = u.id
    where u.created_at >= now() - (weeks || ' weeks')::interval
  )
  select
    cw,
    count(*)::int,
    count(*) filter (where has_profile)::int,
    count(*) filter (where joined_kuo)::int,
    count(*) filter (where activated)::int,
    count(*) filter (where returned)::int
  from cohorts
  group by cw
  order by cw;
end;
$$;

-- ============================================================
-- 3. get_active_user_snapshot() — current-moment DAU/WAU/MAU only
-- (see header comment for why this can't be a historical trend).
-- ============================================================
create or replace function public.get_active_user_snapshot()
returns table (dau int, wau int, mau int, dau_mau_ratio numeric, computed_at timestamptz)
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
    (select count(*) from public.profiles where last_active_at >= date_trunc('day', now()))::int,
    (select count(*) from public.profiles where last_active_at >= now() - interval '7 days')::int,
    (select count(*) from public.profiles where last_active_at >= now() - interval '30 days')::int,
    round(
      (select count(*) from public.profiles where last_active_at >= date_trunc('day', now()))::numeric
      / nullif((select count(*) from public.profiles where last_active_at >= now() - interval '30 days'), 0),
      3
    ),
    now();
end;
$$;

-- ============================================================
-- 4. get_retention_cohorts() — "still active at or after N days
-- post-signup" per weekly signup cohort (see header comment on why
-- this is a cumulative measure, not a precise single-day one).
-- ============================================================
create or replace function public.get_retention_cohorts(weeks int default 8)
returns table (cohort_week date, cohort_size int, d1_retained int, w1_retained int, m1_retained int)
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
      u.created_at as signup_at,
      p.last_active_at
    from auth.users u
    left join public.profiles p on p.id = u.id
    where u.created_at >= now() - (weeks || ' weeks')::interval
      and u.created_at <= now() - interval '1 day'
  )
  select
    cw,
    count(*)::int,
    count(*) filter (where last_active_at >= signup_at + interval '1 day')::int,
    count(*) filter (where last_active_at >= signup_at + interval '7 days' and signup_at <= now() - interval '7 days')::int,
    count(*) filter (where last_active_at >= signup_at + interval '30 days' and signup_at <= now() - interval '30 days')::int
  from cohorts
  group by cw
  order by cw;
end;
$$;

-- ============================================================
-- 5. get_community_health() — per-Kuo activity + a simple, tunable
-- 0-100 health score: half from how much of the membership is
-- actually active (last 30 days), just under a third from raw volume
-- (posts + kuo_messages, capped so one hyperactive Kuo can't blow the
-- scale), and a flat bonus for having any activity in the last 7 days.
-- This is a starting heuristic, not a scientifically derived formula
-- — treat it as a sortable signal, not a precise score.
-- ============================================================
create or replace function public.get_community_health()
returns table (
  community_id uuid,
  name text,
  visibility text,
  member_count int,
  active_members_30d int,
  posts_30d int,
  kuo_messages_30d int,
  is_new_7d boolean,
  is_inactive_30d boolean,
  health_score numeric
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
  with member_counts as (
    select cm.community_id as cid, count(*) as cnt
    from public.community_members cm
    group by cm.community_id
  ),
  active_members as (
    select x.community_id as cid, count(distinct x.user_id) as cnt
    from (
      select km.community_id, km.sender_id as user_id from public.kuo_messages km where km.created_at >= now() - interval '30 days'
      union all
      select po.community_id, po.author_id as user_id from public.posts po
      where po.community_id is not null and po.created_at >= now() - interval '30 days'
    ) x
    group by x.community_id
  ),
  posts_count as (
    select po.community_id as cid, count(*) as cnt
    from public.posts po
    where po.community_id is not null and po.created_at >= now() - interval '30 days'
    group by po.community_id
  ),
  messages_count as (
    select km.community_id as cid, count(*) as cnt
    from public.kuo_messages km
    where km.created_at >= now() - interval '30 days'
    group by km.community_id
  ),
  recent_7d as (
    select cid, true as has_recent from (
      select km.community_id as cid from public.kuo_messages km where km.created_at >= now() - interval '7 days'
      union
      select po.community_id as cid from public.posts po
      where po.community_id is not null and po.created_at >= now() - interval '7 days'
    ) r
    group by cid
  )
  select
    c.id,
    c.name,
    c.visibility,
    coalesce(mc.cnt, 0)::int,
    coalesce(am.cnt, 0)::int,
    coalesce(pc.cnt, 0)::int,
    coalesce(msc.cnt, 0)::int,
    (c.created_at >= now() - interval '7 days'),
    (r7.has_recent is null),
    round(
      (coalesce(am.cnt, 0)::numeric / nullif(coalesce(mc.cnt, 0), 0)) * 50
      + least(coalesce(pc.cnt, 0) + coalesce(msc.cnt, 0), 100) * 0.3
      + (case when r7.has_recent is not null then 20 else 0 end),
      1
    )
  from public.communities c
  left join member_counts mc on mc.cid = c.id
  left join active_members am on am.cid = c.id
  left join posts_count pc on pc.cid = c.id
  left join messages_count msc on msc.cid = c.id
  left join recent_7d r7 on r7.cid = c.id
  order by 10 desc nulls last;
end;
$$;

-- ============================================================
-- 6. get_event_metrics() — weekly events created + interest signups.
-- No attendance/reminder data exists (see header comment).
-- ============================================================
create or replace function public.get_event_metrics(weeks int default 12)
returns table (week_start date, events_created int, total_interest int)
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
  with weeks_series as (
    select generate_series(
      date_trunc('week', now() - (weeks || ' weeks')::interval),
      date_trunc('week', now()),
      interval '1 week'
    )::date as ws
  )
  select
    ws.ws,
    coalesce((select count(*) from public.events e where date_trunc('week', e.created_at)::date = ws.ws), 0)::int,
    coalesce((select count(*) from public.event_interest ei where date_trunc('week', ei.created_at)::date = ws.ws), 0)::int
  from weeks_series ws
  order by ws.ws;
end;
$$;

-- ============================================================
-- 7. get_network_growth() — weekly connection requests/accepts, plus
-- private-Kuo joins as the invite-redemption proxy (see header
-- comment).
-- ============================================================
create or replace function public.get_network_growth(weeks int default 12)
returns table (week_start date, connections_sent int, connections_accepted int, private_kuo_joins int)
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
  with weeks_series as (
    select generate_series(
      date_trunc('week', now() - (weeks || ' weeks')::interval),
      date_trunc('week', now()),
      interval '1 week'
    )::date as ws
  )
  select
    ws.ws,
    coalesce((select count(*) from public.connections co where date_trunc('week', co.created_at)::date = ws.ws), 0)::int,
    coalesce((select count(*) from public.connections co where co.status = 'accepted' and date_trunc('week', co.responded_at)::date = ws.ws), 0)::int,
    coalesce((
      select count(*) from public.community_members cm
      join public.communities c on c.id = cm.community_id
      where c.visibility = 'private' and date_trunc('week', cm.joined_at)::date = ws.ws
    ), 0)::int
  from weeks_series ws
  order by ws.ws;
end;
$$;

-- ============================================================
-- 8. get_safety_overview() / get_reports_by_type() — so a rosy growth
-- trend never hides worsening abuse. Split in two for clean typing:
-- scalars vs. a breakdown table.
-- ============================================================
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
    (select count(*) from public.profiles where banned_at is not null and banned_at >= now() - interval '30 days')::int,
    (select count(*) from public.blocks)::int;
end;
$$;

create or replace function public.get_reports_by_type()
returns table (target_type text, total int, pending int)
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
    case
      when r.post_id is not null then 'post'
      when r.community_id is not null then 'community'
      when r.kuo_message_id is not null then 'kuo_message'
      when r.event_id is not null then 'event'
      when r.reported_user_id is not null then 'user'
    end as tt,
    count(*)::int,
    count(*) filter (where r.status = 'pending')::int
  from public.reports r
  group by 1
  order by 2 desc;
end;
$$;

-- ============================================================
-- 9. get_campus_comparison() — per-school rollup. Communities aren't
-- school-scoped in this schema (no communities.school column) so this
-- deliberately sticks to metrics that ARE directly school-attributed:
-- signups/activity via profiles.school, events via events.school,
-- reports via the reporter's school.
-- ============================================================
create or replace function public.get_campus_comparison()
returns table (
  school text,
  signups_total int,
  signups_30d int,
  wau int,
  retained_7d_rate numeric,
  events_30d int,
  reports_30d int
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
    p.school,
    count(*)::int,
    count(*) filter (where p.created_at >= now() - interval '30 days')::int,
    count(*) filter (where p.last_active_at >= now() - interval '7 days')::int,
    round(
      count(*) filter (
        where p.created_at <= now() - interval '7 days'
        and p.last_active_at >= p.created_at + interval '7 days'
      )::numeric
      / nullif(count(*) filter (where p.created_at <= now() - interval '7 days'), 0),
      3
    ),
    (select count(*) from public.events e where e.school = p.school and e.created_at >= now() - interval '30 days')::int,
    (select count(*) from public.reports r
     join public.profiles reporter on reporter.id = r.reporter_id
     where reporter.school = p.school and r.created_at >= now() - interval '30 days')::int
  from public.profiles p
  group by p.school
  order by 2 desc;
end;
$$;

-- ============================================================
-- Grants — every function above explicitly revoked from PUBLIC first
-- (Postgres grants EXECUTE to PUBLIC by default on a new function),
-- then granted to authenticated. The real gate is each function's own
-- current_admin_role() check above, not these grants.
-- ============================================================
do $$
declare
  fn text;
begin
  foreach fn in array array[
    'public.get_signup_trend(int)',
    'public.get_weekly_funnel(int)',
    'public.get_active_user_snapshot()',
    'public.get_retention_cohorts(int)',
    'public.get_community_health()',
    'public.get_event_metrics(int)',
    'public.get_network_growth(int)',
    'public.get_safety_overview()',
    'public.get_reports_by_type()',
    'public.get_campus_comparison()'
  ]
  loop
    execute format('revoke execute on function %s from public', fn);
    execute format('grant execute on function %s to authenticated', fn);
  end loop;
end $$;
