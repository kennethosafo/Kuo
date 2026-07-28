-- Coverage for 0077_growth_dashboard.sql. The critical property here
-- is authorization — every one of these ten RPCs must reject a
-- non-admin, since they were initially written with only a PUBLIC
-- revoke and no actual current_admin_role() check in the body (caught
-- and fixed before this was ever deployed, not after). Also a handful
-- of functional sanity checks so a broken query doesn't just silently
-- return zeros forever.
begin;
select plan(12);

-- created_at has no default in auth.users (confirmed: every other
-- fixture in this suite leaves it null) — set it explicitly here
-- since get_signup_trend buckets by it.
insert into auth.users (id, created_at) values
  ('99a00000-0000-0000-0000-000000000001', now()), -- owner
  ('99a00000-0000-0000-0000-000000000002', now()); -- plain user
insert into public.profiles (id, full_name, year_level, school, is_official)
values
  ('99a00000-0000-0000-0000-000000000001', 'Owner', 'Year 2', 'Test University', false),
  ('99a00000-0000-0000-0000-000000000002', 'Plain User', 'Year 2', 'Test University', false);

insert into public.admin_users (id, role) values ('99a00000-0000-0000-0000-000000000001', 'owner');

-- ------------------------------------------------------------
-- A plain (non-admin) authenticated user is rejected by every one of
-- the ten growth RPCs.
-- ------------------------------------------------------------
select set_config('request.jwt.claim.sub', '99a00000-0000-0000-0000-000000000002', true);
select set_config('request.jwt.claim.role', 'authenticated', true);
set local role authenticated;

select throws_ok($$select public.get_signup_trend()$$, null, 'Not an admin', 'get_signup_trend rejects a non-admin');
select throws_ok($$select public.get_weekly_funnel()$$, null, 'Not an admin', 'get_weekly_funnel rejects a non-admin');
select throws_ok($$select public.get_active_user_snapshot()$$, null, 'Not an admin', 'get_active_user_snapshot rejects a non-admin');
select throws_ok($$select public.get_retention_cohorts()$$, null, 'Not an admin', 'get_retention_cohorts rejects a non-admin');
select throws_ok($$select public.get_community_health()$$, null, 'Not an admin', 'get_community_health rejects a non-admin');
select throws_ok($$select public.get_event_metrics()$$, null, 'Not an admin', 'get_event_metrics rejects a non-admin');
select throws_ok($$select public.get_network_growth()$$, null, 'Not an admin', 'get_network_growth rejects a non-admin');
select throws_ok($$select public.get_safety_overview()$$, null, 'Not an admin', 'get_safety_overview rejects a non-admin');
select throws_ok($$select public.get_reports_by_type()$$, null, 'Not an admin', 'get_reports_by_type rejects a non-admin');
select throws_ok($$select public.get_campus_comparison()$$, null, 'Not an admin', 'get_campus_comparison rejects a non-admin');

reset role;

-- ------------------------------------------------------------
-- Functional sanity: an admin can call them, and one signup this week
-- actually shows up in get_signup_trend's current week bucket.
-- ------------------------------------------------------------
select set_config('request.jwt.claim.sub', '99a00000-0000-0000-0000-000000000001', true);
set local role authenticated;

select lives_ok($$select public.get_signup_trend()$$, 'an admin can call get_signup_trend');

select cmp_ok(
  (select signups from public.get_signup_trend(1) order by week_start desc limit 1),
  '>=',
  2,
  'this week''s signup bucket includes the two fixture users just created'
);

reset role;

select * from finish();
rollback;
