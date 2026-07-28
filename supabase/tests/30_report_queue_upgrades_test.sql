-- Coverage for 0092_report_queue_upgrades.sql: get_reports_for_review()
-- now returns the reported content's media (media_url/media_type) and
-- takes status_filter / page_limit / page_offset, and
-- get_banned_users()/get_moderation_log() are bounded with defaulted
-- limits so existing zero-argument calls keep working unchanged.
begin;
select plan(9);

insert into auth.users (id) values
  ('9c100000-0000-0000-0000-000000000001'), -- owner (acts as admin throughout)
  ('9c100000-0000-0000-0000-000000000002'), -- reporter
  ('9c100000-0000-0000-0000-000000000003'); -- post author
insert into public.profiles (id, full_name, year_level, school, is_official)
values
  ('9c100000-0000-0000-0000-000000000001', 'Owner', 'Year 2', 'Test University', false),
  ('9c100000-0000-0000-0000-000000000002', 'Reporter', 'Year 2', 'Test University', false),
  ('9c100000-0000-0000-0000-000000000003', 'Author', 'Year 2', 'Test University', false);
insert into public.admin_users (id, role) values ('9c100000-0000-0000-0000-000000000001', 'owner');

select set_config('request.jwt.claim.role', 'authenticated', true);

-- Three posts by the author (one with an image), each reported once.
select set_config('request.jwt.claim.sub', '9c100000-0000-0000-0000-000000000003', true);
set local role authenticated;
insert into public.posts (id, author_id, content, category, image_url)
values
  ('9c200000-0000-0000-0000-000000000001', '9c100000-0000-0000-0000-000000000003', 'post with image', 'general', 'https://example.com/reported.jpg'),
  ('9c200000-0000-0000-0000-000000000002', '9c100000-0000-0000-0000-000000000003', 'plain post', 'general', null),
  ('9c200000-0000-0000-0000-000000000003', '9c100000-0000-0000-0000-000000000003', 'another post', 'general', null);

select set_config('request.jwt.claim.sub', '9c100000-0000-0000-0000-000000000002', true);
insert into public.reports (post_id, reason) values
  ('9c200000-0000-0000-0000-000000000001', 'report one'),
  ('9c200000-0000-0000-0000-000000000002', 'report two'),
  ('9c200000-0000-0000-0000-000000000003', 'report three');

-- Everything below runs as the owner.
select set_config('request.jwt.claim.sub', '9c100000-0000-0000-0000-000000000001', true);

select is(
  (select media_url from public.get_reports_for_review() where post_id = '9c200000-0000-0000-0000-000000000001'),
  'https://example.com/reported.jpg',
  'a reported post''s image comes through as media_url'
);

select is(
  (select media_url from public.get_reports_for_review() where post_id = '9c200000-0000-0000-0000-000000000002'),
  null,
  'a reported post without an image has a null media_url'
);

select is(
  (select count(*)::int from public.get_reports_for_review()),
  3,
  'the default call still returns every report'
);

-- Mark one report reviewed so the status filter has something to
-- split. The report id is captured as an unrestricted connection —
-- reports has no SELECT policy, so reading it under the authenticated
-- role would silently come back null.
reset role;

do $$
declare
  report_id uuid;
begin
  select id into report_id from public.reports
  where post_id = '9c200000-0000-0000-0000-000000000003';
  perform set_config('app.test_report_id', report_id::text, true);
end $$;

set local role authenticated;

select public.admin_update_report_status(
  current_setting('app.test_report_id')::uuid,
  'reviewed',
  'looks fine'
);

select is(
  (select count(*)::int from public.get_reports_for_review('pending')),
  2,
  'status_filter = ''pending'' returns only pending reports'
);

select is(
  (select count(*)::int from public.get_reports_for_review('reviewed')),
  1,
  'status_filter = ''reviewed'' returns only reviewed reports'
);

select throws_ok(
  $$select * from public.get_reports_for_review('bogus')$$,
  null,
  'Invalid status filter',
  'a bogus status filter is rejected'
);

select is(
  (select count(*)::int from public.get_reports_for_review(null, 2)),
  2,
  'page_limit caps the result set'
);

select is(
  (select count(*)::int from public.get_reports_for_review(null, 2, 2)),
  1,
  'page_offset pages into the result set'
);

-- Backward compatibility: the newly bounded list RPCs still work with
-- zero arguments (their limits are defaulted).
select lives_ok(
  $$select * from public.get_banned_users()$$,
  'get_banned_users still works with no arguments'
);

reset role;

select * from finish();
rollback;
