-- muted_phrases: basic own-row CRUD isolation.
begin;
select plan(3);

insert into auth.users (id) values
  ('33300000-0000-0000-0000-000000000001'),
  ('33300000-0000-0000-0000-000000000002');
insert into public.profiles (id, full_name, year_level, school, is_official)
values
  ('33300000-0000-0000-0000-000000000001', 'Alice', 'Year 2', 'Test University', false),
  ('33300000-0000-0000-0000-000000000002', 'Bob', 'Year 2', 'Test University', false);

select set_config('request.jwt.claim.sub', '33300000-0000-0000-0000-000000000001', true);
select set_config('request.jwt.claim.role', 'authenticated', true);
set local role authenticated;
insert into public.muted_phrases (user_id, phrase) values ('33300000-0000-0000-0000-000000000001', 'spoiler');

select is(
  (select count(*)::int from public.muted_phrases where user_id = '33300000-0000-0000-0000-000000000001'),
  1,
  'a user can add their own muted phrase'
);

reset role;
select set_config('request.jwt.claim.sub', '33300000-0000-0000-0000-000000000002', true);
set local role authenticated;

select is(
  (select count(*)::int from public.muted_phrases),
  0,
  'a different user cannot see someone else''s muted phrases'
);

select throws_ok(
  $$insert into public.muted_phrases (user_id, phrase) values ('33300000-0000-0000-0000-000000000001', 'spam')$$,
  '42501',
  null,
  'a user cannot insert a muted phrase into someone else''s list'
);

select * from finish();
rollback;
