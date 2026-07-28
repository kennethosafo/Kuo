-- Coverage for 0074_admin_moderation_dashboard.sql: the admin_users
-- allowlist has no policies at all (default-deny), so every check
-- here matters — a mistake would either lock owners out entirely or
-- let a non-admin reach a privileged RPC.
begin;
select plan(12);

insert into auth.users (id) values
  ('99300000-0000-0000-0000-000000000001'),
  ('99300000-0000-0000-0000-000000000002'),
  ('99300000-0000-0000-0000-000000000003');
insert into public.profiles (id, full_name, year_level, school, is_official)
values
  ('99300000-0000-0000-0000-000000000001', 'Owner', 'Year 2', 'Test University', false),
  ('99300000-0000-0000-0000-000000000002', 'Moderator', 'Year 2', 'Test University', false),
  ('99300000-0000-0000-0000-000000000003', 'Plain User', 'Year 2', 'Test University', false);

-- Bootstrap the one legitimate way this table is ever seeded outside
-- the RPCs: a direct insert as an unrestricted (non-authenticated-
-- role) connection, mirroring the real deploy-time bootstrap step.
insert into public.admin_users (id, role) values ('99300000-0000-0000-0000-000000000001', 'owner');

-- A plain user cannot reach any admin RPC.
select set_config('request.jwt.claim.sub', '99300000-0000-0000-0000-000000000003', true);
select set_config('request.jwt.claim.role', 'authenticated', true);
set local role authenticated;

select throws_ok(
  $$select public.get_reports_for_review()$$,
  null,
  'Not an admin',
  'a plain user cannot call get_reports_for_review'
);

select throws_ok(
  $$select public.admin_ban_user('99300000-0000-0000-0000-000000000002', 'test')$$,
  null,
  'Not an admin',
  'a plain user cannot ban anyone'
);

reset role;

-- The owner promotes a moderator — must actually work and persist.
select set_config('request.jwt.claim.sub', '99300000-0000-0000-0000-000000000001', true);
set local role authenticated;

select lives_ok(
  $$select public.admin_add_moderator('99300000-0000-0000-0000-000000000002', 'moderator')$$,
  'the owner can add a moderator'
);

reset role;

select is(
  (select role from public.admin_users where id = '99300000-0000-0000-0000-000000000002'),
  'moderator',
  'the new moderator row actually persisted'
);

-- A moderator cannot add/remove other admins (owner-only).
select set_config('request.jwt.claim.sub', '99300000-0000-0000-0000-000000000002', true);
set local role authenticated;

select throws_ok(
  $$select public.admin_add_moderator('99300000-0000-0000-0000-000000000003', 'moderator')$$,
  null,
  'Only an owner can manage admins',
  'a moderator cannot promote anyone to admin'
);

-- A moderator CAN ban a user and update report status.
select lives_ok(
  $$select public.admin_ban_user('99300000-0000-0000-0000-000000000003', 'spam')$$,
  'a moderator can ban a plain user'
);

reset role;

select is(
  (select banned_at is not null from public.profiles where id = '99300000-0000-0000-0000-000000000003'),
  true,
  'the ban actually persisted'
);

-- A banned user cannot lift their own ban via the normal client path
-- (profiles_update_own) — the guard trigger must revert it. In real
-- usage each RPC call is its own PostgREST-managed transaction, so the
-- admin_ban_action flag set inside admin_ban_user above would never
-- have been visible here at all; this whole pgTAP file is one shared
-- transaction, so it has to be explicitly cleared to accurately
-- simulate that.
select set_config('app.admin_ban_action', 'false', true);
select set_config('request.jwt.claim.sub', '99300000-0000-0000-0000-000000000003', true);
set local role authenticated;

update public.profiles set banned_at = null, ban_reason = null where id = '99300000-0000-0000-0000-000000000003';

reset role;

select is(
  (select banned_at is not null from public.profiles where id = '99300000-0000-0000-0000-000000000003'),
  true,
  'a banned user cannot self-unban through a raw profile update'
);

-- The owner unbans through the proper RPC — must actually work.
select set_config('request.jwt.claim.sub', '99300000-0000-0000-0000-000000000001', true);
set local role authenticated;

select lives_ok(
  $$select public.admin_unban_user('99300000-0000-0000-0000-000000000003')$$,
  'the owner can unban through the RPC'
);

reset role;

select is(
  (select banned_at from public.profiles where id = '99300000-0000-0000-0000-000000000003'),
  null,
  'the unban actually persisted'
);

-- The owner can never remove themselves as the last remaining owner.
select set_config('request.jwt.claim.sub', '99300000-0000-0000-0000-000000000001', true);
set local role authenticated;

select throws_ok(
  $$select public.admin_remove_moderator('99300000-0000-0000-0000-000000000001')$$,
  null,
  'Cannot remove the last remaining owner',
  'the last remaining owner cannot be removed'
);

reset role;

-- Every action taken above was actually logged.
select cmp_ok(
  (select count(*)::int from public.moderation_actions),
  '>=',
  3,
  'moderation actions were recorded in the audit log'
);

select * from finish();
rollback;
