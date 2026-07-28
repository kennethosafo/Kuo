-- Was: a regression test for the CONFIRMED-LIVE data leak fixed in
-- 0061_reports_review_and_default_acl.sql (reports_review granted
-- SELECT to authenticated despite being documented as dashboard-only).
--
-- reports_review itself was dropped in
-- 0074_admin_moderation_dashboard.sql — it had also drifted stale
-- (never updated for reported_user_id/status from 0069) and is fully
-- superseded by get_reports_for_review(), a SECURITY DEFINER RPC that
-- checks admin_users internally instead of relying on grants alone.
-- This file now confirms both halves of that replacement: the old
-- leaky surface is actually gone, not just superseded by something
-- equally reachable by a non-admin (that specific authorization
-- boundary has its own fuller coverage in
-- 13_admin_moderation_test.sql).
begin;
select plan(3);

select is(
  to_regclass('public.reports_review'),
  null,
  'reports_review no longer exists — replaced by get_reports_for_review()'
);

insert into auth.users (id) values ('33333333-3333-3333-3333-333333333333');
insert into public.profiles (id, full_name, year_level, school, is_official)
values ('33333333-3333-3333-3333-333333333333', 'Reader', 'Year 1', 'Test University', false);

select set_config('request.jwt.claim.sub', '33333333-3333-3333-3333-333333333333', true);
select set_config('request.jwt.claim.role', 'authenticated', true);
set local role authenticated;

select throws_ok(
  $$select public.get_reports_for_review()$$,
  null,
  'Not an admin',
  'a non-admin authenticated user is denied by get_reports_for_review'
);

reset role;
set local role anon;
select throws_ok(
  $$select public.get_reports_for_review()$$,
  '42501',
  null,
  'the anon role has no execute grant on get_reports_for_review at all'
);

select * from finish();
rollback;
