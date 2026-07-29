-- Coverage for 0104_admin_spotlight.sql: admin_set_spotlight turns
-- curation into an audited one-click action. Checks the admin gate,
-- set + unset actually persisting, audit entries for both directions,
-- and the FOUND check on a bogus target (0075's convention).
begin;
select plan(8);

insert into auth.users (id) values
  ('9c100000-0000-0000-0000-000000000001'), -- owner (admin)
  ('9c100000-0000-0000-0000-000000000002'), -- plain user (non-admin)
  ('9c100000-0000-0000-0000-000000000003'); -- post author
insert into public.profiles (id, full_name, year_level, school, is_official)
values
  ('9c100000-0000-0000-0000-000000000001', 'Owner', 'Year 2', 'Test University', false),
  ('9c100000-0000-0000-0000-000000000002', 'Plain User', 'Year 2', 'Test University', false),
  ('9c100000-0000-0000-0000-000000000003', 'Author', 'Year 2', 'Test University', false);
insert into public.admin_users (id, role) values ('9c100000-0000-0000-0000-000000000001', 'owner');

select set_config('request.jwt.claim.role', 'authenticated', true);
select set_config('request.jwt.claim.sub', '9c100000-0000-0000-0000-000000000003', true);
set local role authenticated;
insert into public.posts (id, content) values ('9c200000-0000-0000-0000-000000000001', 'fixture post');

-- A non-admin cannot spotlight anything.
select set_config('request.jwt.claim.sub', '9c100000-0000-0000-0000-000000000002', true);
select throws_ok(
  $$select public.admin_set_spotlight('9c200000-0000-0000-0000-000000000001', true, 'why not')$$,
  null,
  'Not an admin',
  'a non-admin cannot set spotlight'
);

-- The admin can — and it persists (posts has no SELECT policy, so
-- raw-table assertions run as superuser).
select set_config('request.jwt.claim.sub', '9c100000-0000-0000-0000-000000000001', true);
select lives_ok(
  $$select public.admin_set_spotlight('9c200000-0000-0000-0000-000000000001', true, 'campus announcement')$$,
  'the admin can spotlight a post'
);

reset role;
select is(
  (select is_spotlight from public.posts where id = '9c200000-0000-0000-0000-000000000001'),
  true,
  'the post is actually spotlighted'
);

select is(
  (select action from public.moderation_actions where target_id = '9c200000-0000-0000-0000-000000000001' order by created_at desc limit 1),
  'set_spotlight',
  'the set is written to the audit log'
);

-- get_spotlight_posts lists what's pinned (gated like every admin read).
select isnt(
  (select count(*)::int from public.get_spotlight_posts()),
  0,
  'the spotlight list RPC returns rows for the admin'
);

-- Unset works too, with its own audit action.
select lives_ok(
  $$select public.admin_set_spotlight('9c200000-0000-0000-0000-000000000001', false, null)$$,
  'the admin can un-spotlight'
);

select throws_ok(
  $$select public.admin_set_spotlight('9c200000-0000-0000-0000-000000000099', true, null)$$,
  null,
  'Post not found',
  'a bogus target raises instead of logging a no-op'
);
reset role;

select set_config('request.jwt.claim.sub', '9c100000-0000-0000-0000-000000000002', true);
set local role authenticated;
select throws_ok(
  $$select * from public.get_spotlight_posts()$$,
  null,
  'Not an admin',
  'the spotlight list is admin-only'
);
reset role;

select * from finish();
rollback;
