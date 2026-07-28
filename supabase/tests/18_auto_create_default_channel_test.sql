-- Regression test for the bug fixed in
-- 0079_auto_create_default_channel.sql: creating a community never
-- created a default channel, discovered live in production during
-- real-device testing — a newly created Kuo had zero kuo_channels
-- rows, making its chat completely unusable.
begin;
select plan(3);

insert into auth.users (id) values ('99c00000-0000-0000-0000-000000000001');
insert into public.profiles (id, full_name, year_level, school, is_official)
values ('99c00000-0000-0000-0000-000000000001', 'Creator', 'Year 2', 'Test University', false);

select set_config('request.jwt.claim.sub', '99c00000-0000-0000-0000-000000000001', true);
select set_config('request.jwt.claim.role', 'authenticated', true);
set local role authenticated;
insert into public.communities (id, name, description)
values ('99d00000-0000-0000-0000-000000000001', 'Auto Channel Test', 'fixture');
reset role;

select is(
  (select count(*)::int from public.kuo_channels where community_id = '99d00000-0000-0000-0000-000000000001'),
  1,
  'creating a community automatically creates exactly one channel'
);

select is(
  (select name from public.kuo_channels
   where community_id = '99d00000-0000-0000-0000-000000000001' and is_default),
  'General',
  'the auto-created channel is named General and marked as the default'
);

select is(
  (select created_by from public.kuo_channels where community_id = '99d00000-0000-0000-0000-000000000001'),
  '99c00000-0000-0000-0000-000000000001',
  'the auto-created channel is attributed to the community''s creator'
);

select * from finish();
rollback;
