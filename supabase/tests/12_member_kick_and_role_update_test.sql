-- Regression test for the CONFIRMED-BROKEN bug fixed in
-- 0072_fix_member_kick_and_role_update.sql: community_members_delete_
-- admin_kick and community_members_update_role_owner (both from
-- 0033) looked correct in isolation but never actually matched any
-- row but the caller's own — Postgres additionally requires an
-- UPDATE/DELETE target to be visible under the table's SELECT
-- policies, and community_members_select_own is deliberately own-row-
-- only. Kicking a member or changing anyone else's role has never
-- worked. Fixed via kick_community_member/set_community_member_role,
-- two SECURITY DEFINER RPCs that authorize explicitly instead of
-- relying on RLS for a case Postgres can't express that way here.
begin;
select plan(8);

insert into auth.users (id) values
  ('99100000-0000-0000-0000-000000000001'),
  ('99100000-0000-0000-0000-000000000002'),
  ('99100000-0000-0000-0000-000000000003');
insert into public.profiles (id, full_name, year_level, school, is_official)
values
  ('99100000-0000-0000-0000-000000000001', 'Owner', 'Year 2', 'Test University', false),
  ('99100000-0000-0000-0000-000000000002', 'Admin', 'Year 2', 'Test University', false),
  ('99100000-0000-0000-0000-000000000003', 'Member', 'Year 2', 'Test University', false);

select set_config('request.jwt.claim.sub', '99100000-0000-0000-0000-000000000001', true);
select set_config('request.jwt.claim.role', 'authenticated', true);
set local role authenticated;
insert into public.communities (id, name, description)
values ('99200000-0000-0000-0000-000000000001', 'Test Kuo', 'fixture');
reset role;

insert into public.community_members (community_id, user_id, role) values
  ('99200000-0000-0000-0000-000000000001', '99100000-0000-0000-0000-000000000002', 'admin'),
  ('99200000-0000-0000-0000-000000000001', '99100000-0000-0000-0000-000000000003', 'member');

-- An admin cannot kick another admin or the owner (mirrors the old
-- policy's own restriction) — this is the exact scenario a caller-
-- side-only authorization check would have missed.
select set_config('request.jwt.claim.sub', '99100000-0000-0000-0000-000000000002', true);
set local role authenticated;

select throws_ok(
  $$select public.kick_community_member('99200000-0000-0000-0000-000000000001', '99100000-0000-0000-0000-000000000001')$$,
  null,
  'Can only remove a member',
  'an admin cannot kick the owner'
);

reset role;

-- The owner kicks the plain member — this must actually delete the
-- row, not just report success.
select set_config('request.jwt.claim.sub', '99100000-0000-0000-0000-000000000001', true);
set local role authenticated;

select lives_ok(
  $$select public.kick_community_member('99200000-0000-0000-0000-000000000001', '99100000-0000-0000-0000-000000000003')$$,
  'the owner can kick a plain member'
);

reset role;

select is(
  (select count(*)::int from public.community_members
   where community_id = '99200000-0000-0000-0000-000000000001' and user_id = '99100000-0000-0000-0000-000000000003'),
  0,
  'the kicked member''s row is actually gone, not just reported as removed'
);

-- A non-member/non-admin cannot kick anyone.
select set_config('request.jwt.claim.sub', '99100000-0000-0000-0000-000000000003', true);
set local role authenticated;

select throws_ok(
  $$select public.kick_community_member('99200000-0000-0000-0000-000000000001', '99100000-0000-0000-0000-000000000002')$$,
  null,
  'Only the owner or an admin can remove members',
  'someone with no membership row cannot kick anyone'
);

reset role;

-- An admin cannot promote/demote anyone (owner-only).
select set_config('request.jwt.claim.sub', '99100000-0000-0000-0000-000000000002', true);
set local role authenticated;

select throws_ok(
  $$select public.set_community_member_role('99200000-0000-0000-0000-000000000001', '99100000-0000-0000-0000-000000000002', 'member')$$,
  null,
  'Only the owner can change member roles',
  'an admin cannot change anyone''s role, including their own'
);

reset role;

-- The owner promotes the admin back down to member — must actually
-- persist.
select set_config('request.jwt.claim.sub', '99100000-0000-0000-0000-000000000001', true);
set local role authenticated;

select lives_ok(
  $$select public.set_community_member_role('99200000-0000-0000-0000-000000000001', '99100000-0000-0000-0000-000000000002', 'member')$$,
  'the owner can demote an admin to member'
);

reset role;

select is(
  (select role from public.community_members
   where community_id = '99200000-0000-0000-0000-000000000001' and user_id = '99100000-0000-0000-0000-000000000002'),
  'member',
  'the role change actually persisted, not just reported as successful'
);

-- The owner can never be re-targeted through this path, even by
-- themselves.
set local role authenticated;
select throws_ok(
  $$select public.set_community_member_role('99200000-0000-0000-0000-000000000001', '99100000-0000-0000-0000-000000000001', 'admin')$$,
  null,
  'Cannot change that member''s role',
  'the owner''s own role can never be changed through this RPC'
);

reset role;

select * from finish();
rollback;
