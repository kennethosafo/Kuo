-- Coverage for 0083_admin_ban_visibility.sql: get_reports_for_review()
-- now exposes target_user_banned, and get_banned_users() exists at
-- all — before this, the admin dashboard had no way to see who's
-- currently banned or ever unban them.
begin;
select plan(5);

insert into auth.users (id) values
  ('ab100000-0000-0000-0000-000000000001'), -- owner (acts throughout, never banned)
  ('ab100000-0000-0000-0000-000000000002'), -- reporter
  ('ab100000-0000-0000-0000-000000000003'); -- reported/banned target
insert into public.profiles (id, full_name, year_level, school, is_official)
values
  ('ab100000-0000-0000-0000-000000000001', 'Owner', 'Year 2', 'Test University', false),
  ('ab100000-0000-0000-0000-000000000002', 'Reporter', 'Year 2', 'Test University', false),
  ('ab100000-0000-0000-0000-000000000003', 'Target', 'Year 2', 'Test University', false);
insert into public.admin_users (id, role) values ('ab100000-0000-0000-0000-000000000001', 'owner');

-- reporter_id is auto-set by set_report_reporter() from auth.uid(),
-- not the client — inserting as the reporter against the target
-- correctly satisfies reports_not_self_reported.
select set_config('request.jwt.claim.sub', 'ab100000-0000-0000-0000-000000000002', true);
select set_config('request.jwt.claim.role', 'authenticated', true);
set local role authenticated;
insert into public.reports (reported_user_id, reason) values ('ab100000-0000-0000-0000-000000000003', 'placeholder');
reset role;

select set_config('request.jwt.claim.sub', 'ab100000-0000-0000-0000-000000000001', true);
set local role authenticated;

select is(
  (select target_user_banned from public.get_reports_for_review() where reason = 'placeholder'),
  false,
  'target_user_banned is false before any ban'
);

select public.admin_ban_user('ab100000-0000-0000-0000-000000000003', 'test');

select is(
  (select target_user_banned from public.get_reports_for_review() where reason = 'placeholder'),
  true,
  'target_user_banned flips to true once the reported user is banned'
);

select is(
  (select count(*)::int from public.get_banned_users() where id = 'ab100000-0000-0000-0000-000000000003'),
  1,
  'the banned user now appears in get_banned_users()'
);

select public.admin_unban_user('ab100000-0000-0000-0000-000000000003');

select is(
  (select count(*)::int from public.get_banned_users() where id = 'ab100000-0000-0000-0000-000000000003'),
  0,
  'unbanning removes them from get_banned_users()'
);

reset role;

select set_config('request.jwt.claim.sub', 'ab100000-0000-0000-0000-000000000002', true);
set local role authenticated;

select throws_ok(
  $$select public.get_banned_users()$$,
  null,
  'Not an admin',
  'a non-admin cannot call get_banned_users'
);

reset role;

select * from finish();
rollback;
