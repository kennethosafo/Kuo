-- my_reports: mirrors the exact reports_review leak found and fixed
-- earlier (02_reports_review_lockdown_test.sql) — this is a NEW view
-- exposing report data, so it gets the same scrutiny from day one: a
-- reporter must see their own report's status and nothing else, and
-- must never see anyone else's reports (including reports made
-- against themselves).
begin;
select plan(7);

insert into auth.users (id) values
  ('44400000-0000-0000-0000-000000000001'),
  ('44400000-0000-0000-0000-000000000002'),
  ('44400000-0000-0000-0000-000000000003');
insert into public.profiles (id, full_name, year_level, school, is_official)
values
  ('44400000-0000-0000-0000-000000000001', 'Reporter', 'Year 2', 'Test University', false),
  ('44400000-0000-0000-0000-000000000002', 'Other Reporter', 'Year 2', 'Test University', false),
  ('44400000-0000-0000-0000-000000000003', 'Reported Person', 'Year 2', 'Test University', false);

-- Reporter A reports a person.
select set_config('request.jwt.claim.sub', '44400000-0000-0000-0000-000000000001', true);
select set_config('request.jwt.claim.role', 'authenticated', true);
set local role authenticated;
insert into public.reports (reported_user_id, reason) values ('44400000-0000-0000-0000-000000000003', 'spam');

select is(
  (select target_type from public.my_reports limit 1),
  'user',
  'the reporter sees their own report with the correct target_type'
);

select is(
  (select status from public.my_reports limit 1),
  'pending',
  'a freshly-submitted report defaults to pending status'
);

select is(
  (select count(*)::int from public.my_reports),
  1,
  'the reporter sees exactly their own report, no more'
);

-- A moderator action (simulated directly, since no moderation UI
-- exists yet) must be visible back to the reporter through the view.
reset role;
update public.reports set status = 'reviewed' where reporter_id = '44400000-0000-0000-0000-000000000001';

select set_config('request.jwt.claim.sub', '44400000-0000-0000-0000-000000000001', true);
set local role authenticated;
select is(
  (select status from public.my_reports limit 1),
  'reviewed',
  'a status change is visible to the reporter through my_reports'
);

reset role;

-- Another user who filed no report must see nothing.
select set_config('request.jwt.claim.sub', '44400000-0000-0000-0000-000000000002', true);
set local role authenticated;
select is(
  (select count(*)::int from public.my_reports),
  0,
  'an unrelated user with no reports of their own sees nothing'
);

reset role;

-- The reported person themselves must never see the report made
-- against them (that's the moderator's job, not theirs).
select set_config('request.jwt.claim.sub', '44400000-0000-0000-0000-000000000003', true);
set local role authenticated;
select is(
  (select count(*)::int from public.my_reports),
  0,
  'the person who was reported cannot see the report made against them'
);

reset role;

-- The reporter must not be able to self-mark their own report
-- reviewed/dismissed by writing the base table directly. reports has
-- no UPDATE (or SELECT) RLS policy at all, so — unlike a missing
-- table-level GRANT, which raises 42501 — this silently matches zero
-- rows instead of throwing (confirmed empirically: an UPDATE with no
-- applicable RLS policy succeeds with "UPDATE 0", it doesn't error).
-- The real assertion is that the row is provably unchanged afterward.
select set_config('request.jwt.claim.sub', '44400000-0000-0000-0000-000000000001', true);
set local role authenticated;
update public.reports set status = 'dismissed' where reporter_id = '44400000-0000-0000-0000-000000000001';

reset role;
select is(
  (select status from public.reports where reporter_id = '44400000-0000-0000-0000-000000000001'),
  'reviewed',
  'a reporter''s direct UPDATE against the base table has no effect — status is still whatever the moderator set'
);

select * from finish();
rollback;
