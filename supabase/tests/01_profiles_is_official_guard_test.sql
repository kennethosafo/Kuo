-- Regression test for the CONFIRMED-LIVE privilege escalation fixed in
-- 0060_guard_is_official.sql: profiles_update_own (0001_init.sql) has
-- no `with check`, so before the guard trigger existed, any
-- authenticated user could set their own is_official to true and pass
-- RLS outright. This test fails loudly if that guard is ever removed
-- or weakened by a future migration.
begin;
select plan(4);

insert into auth.users (id) values
  ('11111111-1111-1111-1111-111111111111');

insert into public.profiles (id, full_name, year_level, school, bio, is_official)
values ('11111111-1111-1111-1111-111111111111', 'Test Student', 'Year 2', 'Test University', 'original bio', false);

select set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', true);
select set_config('request.jwt.claim.role', 'authenticated', true);
set local role authenticated;

-- The escalation attempt itself must not error — RLS still lets the
-- user update their own row, since USING(auth.uid() = id) is
-- satisfied. The trigger silently reverts the privileged column
-- rather than rejecting the whole statement (matches the existing
-- "own row, most columns" UX — see 0060's own comment).
update public.profiles set is_official = true where id = '11111111-1111-1111-1111-111111111111';

select is(
  (select is_official from public.profiles where id = '11111111-1111-1111-1111-111111111111'),
  false,
  'authenticated user cannot self-escalate is_official to true'
);

-- A normal, legitimate field must still be editable through the same
-- policy — the trigger must not become a blanket lock on the row.
update public.profiles set bio = 'updated bio' where id = '11111111-1111-1111-1111-111111111111';

select is(
  (select bio from public.profiles where id = '11111111-1111-1111-1111-111111111111'),
  'updated bio',
  'authenticated user can still edit their own non-privileged fields'
);

-- A second authenticated user must not be able to touch the first
-- user's row at all (baseline profiles_update_own row scoping).
reset role;
insert into auth.users (id) values
  ('22222222-2222-2222-2222-222222222222');
insert into public.profiles (id, full_name, year_level, school, is_official)
values ('22222222-2222-2222-2222-222222222222', 'Other Student', 'Year 3', 'Test University', false);

select set_config('request.jwt.claim.sub', '22222222-2222-2222-2222-222222222222', true);
set local role authenticated;
update public.profiles set is_official = true where id = '11111111-1111-1111-1111-111111111111';

-- profiles_update_own's USING clause already blocks a cross-user
-- update outright (zero rows affected, not merely reverted) — verify
-- as postgres, since the impersonated user can't even SELECT a row
-- that isn't theirs to check it.
reset role;
select is(
  (select is_official from public.profiles where id = '11111111-1111-1111-1111-111111111111'),
  false,
  'a different authenticated user cannot set is_official on someone else''s row either'
);

reset role;
select is(
  (select is_official from public.profiles where id = '22222222-2222-2222-2222-222222222222'),
  false,
  'the second test user''s own row was never escalated by the cross-user attempt'
);

select * from finish();
rollback;
