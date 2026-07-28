-- Regression test for the privilege escalation fixed in
-- 0052_guard_community_member_update.sql, the same bug class as
-- 01_profiles_is_official_guard_test.sql: community_members_update_own
-- (0024) lets a member update ANY column on their own row, including
-- role itself — nothing but the guard trigger stops a plain member
-- from setting their own role to 'owner'.
begin;
select plan(3);

insert into auth.users (id) values
  ('44444444-4444-4444-4444-444444444444'),
  ('66666666-6666-6666-6666-666666666666');
insert into public.profiles (id, full_name, year_level, school, is_official)
values
  ('44444444-4444-4444-4444-444444444444', 'Member', 'Year 2', 'Test University', false),
  ('66666666-6666-6666-6666-666666666666', 'Creator', 'Year 4', 'Test University', false);

-- created_by is force-overwritten to auth.uid() by a trigger
-- (0015_user_created_communities.sql), which also auto-joins that
-- user as 'owner' — so the creator has to actually be impersonated
-- for this insert, using a separate fixture user so it doesn't
-- collide with the 'member' row inserted for the real test subject.
select set_config('request.jwt.claim.sub', '66666666-6666-6666-6666-666666666666', true);
select set_config('request.jwt.claim.role', 'authenticated', true);
set local role authenticated;
insert into public.communities (id, name, description)
values ('55555555-5555-5555-5555-555555555555', 'Test Community', 'fixture');
reset role;

insert into public.community_members (community_id, user_id, role)
values ('55555555-5555-5555-5555-555555555555', '44444444-4444-4444-4444-444444444444', 'member');

select set_config('request.jwt.claim.sub', '44444444-4444-4444-4444-444444444444', true);
select set_config('request.jwt.claim.role', 'authenticated', true);
set local role authenticated;

select throws_ok(
  $$update public.community_members set role = 'owner' where community_id = '55555555-5555-5555-5555-555555555555' and user_id = '44444444-4444-4444-4444-444444444444'$$,
  null,
  'You can only change your own notification settings',
  'a plain member cannot self-promote to owner by updating their own row'
);

-- The same self-update path must still work for its actual purpose.
update public.community_members set mentions_only = true
where community_id = '55555555-5555-5555-5555-555555555555' and user_id = '44444444-4444-4444-4444-444444444444';

select is(
  (select mentions_only from public.community_members
   where community_id = '55555555-5555-5555-5555-555555555555' and user_id = '44444444-4444-4444-4444-444444444444'),
  true,
  'a member can still update their own mentions_only setting'
);

reset role;
select is(
  (select role from public.community_members
   where community_id = '55555555-5555-5555-5555-555555555555' and user_id = '44444444-4444-4444-4444-444444444444'),
  'member',
  'the role column itself was never actually changed by the blocked escalation attempt'
);

select * from finish();
rollback;
