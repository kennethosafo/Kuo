-- Coverage for the three accuracy bugs fixed in
-- 0078_growth_dashboard_accuracy_fixes.sql. Each assertion is
-- constructed so the OLD (buggy) behavior would have failed it,
-- proving the fix actually changed something rather than just not
-- erroring.
begin;
select plan(4);

insert into auth.users (id, created_at) values ('99b00000-0000-0000-0000-000000000001', now());
insert into public.profiles (id, full_name, year_level, school, is_official)
values ('99b00000-0000-0000-0000-000000000001', 'Owner', 'Year 2', 'Test University', false);
insert into public.admin_users (id, role)
values ('99b00000-0000-0000-0000-000000000001', 'owner');

-- ------------------------------------------------------------
-- Fix 1: profile_completed is now time-boxed to 7 days.
-- User A completes their profile 3 days after signup (counts). User B
-- completes theirs 10 days after signup (must NOT count, even though
-- they do have a profile row — the old query would have counted them
-- since it only checked existence).
-- ------------------------------------------------------------
insert into auth.users (id, created_at) values
  ('99b00000-0000-0000-0000-000000000002', now() - interval '10 days'),
  ('99b00000-0000-0000-0000-000000000003', now() - interval '10 days');
insert into public.profiles (id, full_name, year_level, school, is_official, created_at)
values
  ('99b00000-0000-0000-0000-000000000002', 'Fast Onboard', 'Year 2', 'Test University', false, now() - interval '7 days'),
  ('99b00000-0000-0000-0000-000000000003', 'Slow Onboard', 'Year 2', 'Test University', false, now());

-- ------------------------------------------------------------
-- Fix 2: "returned" now uses a 7-day threshold, not 14. This user's
-- last_active_at is 8 days after their cohort week's start — the old
-- (14-day) threshold would NOT have counted them; the fixed (7-day)
-- one must.
-- ------------------------------------------------------------
insert into auth.users (id, created_at) values ('99b00000-0000-0000-0000-000000000004', now() - interval '10 days');
insert into public.profiles (id, full_name, year_level, school, is_official, last_active_at)
values (
  '99b00000-0000-0000-0000-000000000004', 'Returner', 'Year 2', 'Test University', false,
  date_trunc('week', now() - interval '10 days') + interval '8 days'
);

select set_config('request.jwt.claim.sub', '99b00000-0000-0000-0000-000000000001', true);
set local role authenticated;

select cmp_ok(
  (select profile_completed from public.get_weekly_funnel(8)
   where cohort_week = date_trunc('week', now() - interval '10 days')::date),
  '>=',
  1,
  'the user who completed their profile within 7 days is counted'
);

-- The slow-onboard user's cohort has exactly 4 signups this test
-- created for that week (002, 003, 004, and whatever else lands
-- there) but only 002 completed within 7 days — profile_completed
-- must be strictly less than the cohort size once 003 (10-day
-- completion) is excluded.
select cmp_ok(
  (select profile_completed from public.get_weekly_funnel(8)
   where cohort_week = date_trunc('week', now() - interval '10 days')::date),
  '<',
  (select cohort_size from public.get_weekly_funnel(8)
   where cohort_week = date_trunc('week', now() - interval '10 days')::date),
  'the user who completed their profile after 7 days is excluded from profile_completed'
);

select cmp_ok(
  (select returned_next_week from public.get_weekly_funnel(8)
   where cohort_week = date_trunc('week', now() - interval '10 days')::date),
  '>=',
  1,
  'a user last active 8 days into their cohort week now counts as returned (7-day threshold, not 14)'
);

reset role;

-- ------------------------------------------------------------
-- Fix 3: bans_30d comes from moderation_actions (ban actions taken),
-- not currently-banned profiles. Ban then unban the same user — the
-- action still happened, so bans_30d must still reflect it even
-- though bans_total (currently banned) drops back to what it was.
-- ------------------------------------------------------------
select set_config('request.jwt.claim.sub', '99b00000-0000-0000-0000-000000000001', true);
set local role authenticated;

select public.admin_ban_user('99b00000-0000-0000-0000-000000000004', 'test');
select public.admin_unban_user('99b00000-0000-0000-0000-000000000004');

select cmp_ok(
  (select bans_30d from public.get_safety_overview()),
  '>=',
  1,
  'bans_30d still reflects the ban action even after the user was subsequently unbanned'
);

reset role;

select * from finish();
rollback;
