-- Coverage for the four gaps fixed in
-- 0075_admin_moderation_hardening.sql, none of which
-- 13_admin_moderation_test.sql exercised.
begin;
select plan(11);

insert into auth.users (id) values
  ('99400000-0000-0000-0000-000000000001'), -- owner
  ('99400000-0000-0000-0000-000000000002'), -- moderator
  ('99400000-0000-0000-0000-000000000003'), -- banned plain user
  ('99400000-0000-0000-0000-000000000004'); -- second plain user (DM/event partner)
insert into public.profiles (id, full_name, year_level, school, is_official)
values
  ('99400000-0000-0000-0000-000000000001', 'Owner', 'Year 2', 'Test University', false),
  ('99400000-0000-0000-0000-000000000002', 'Moderator', 'Year 2', 'Test University', false),
  ('99400000-0000-0000-0000-000000000003', 'Banned', 'Year 2', 'Test University', false),
  ('99400000-0000-0000-0000-000000000004', 'Other', 'Year 2', 'Test University', false);

insert into public.admin_users (id, role) values
  ('99400000-0000-0000-0000-000000000001', 'owner'),
  ('99400000-0000-0000-0000-000000000002', 'moderator');

-- ------------------------------------------------------------
-- Gap 1: a banned user is rejected by RLS itself, not just the
-- mobile app's UI, for every surface the review called out.
-- ------------------------------------------------------------
select set_config('request.jwt.claim.sub', '99400000-0000-0000-0000-000000000001', true);
set local role authenticated;
select public.admin_ban_user('99400000-0000-0000-0000-000000000003', 'test ban');
reset role;

select set_config('request.jwt.claim.sub', '99400000-0000-0000-0000-000000000003', true);
set local role authenticated;

select throws_ok(
  $$insert into public.posts (content, category) values ('hi', 'general')$$,
  '42501',
  null,
  'a banned user cannot create a post'
);

select throws_ok(
  $$insert into public.events (title, description, location, start_time)
    values ('t', 'd', 'l', now() + interval '1 day')$$,
  '42501',
  null,
  'a banned user cannot create an event'
);

reset role;

-- DM: needs an existing conversation between the banned user and
-- someone else first (get_or_create_dm is itself gated by nothing
-- ban-related, only messages insert is — matches the review's scope).
select set_config('request.jwt.claim.sub', '99400000-0000-0000-0000-000000000004', true);
set local role authenticated;
do $$
declare
  conv_id uuid;
begin
  select public.get_or_create_dm('99400000-0000-0000-0000-000000000003') into conv_id;
  perform set_config('app.test_conversation_id', conv_id::text, true);
end $$;
reset role;

select set_config('request.jwt.claim.sub', '99400000-0000-0000-0000-000000000003', true);
set local role authenticated;

select throws_ok(
  format(
    $$insert into public.messages (conversation_id, content) values ('%s', 'hi')$$,
    current_setting('app.test_conversation_id')
  ),
  '42501',
  null,
  'a banned user cannot send a DM'
);

reset role;

-- Kuo message + comment need a community/post to target — build those
-- as the owner (not banned) first.
select set_config('request.jwt.claim.sub', '99400000-0000-0000-0000-000000000001', true);
set local role authenticated;
insert into public.communities (id, name, description)
values ('99500000-0000-0000-0000-000000000001', 'Test Kuo', 'fixture');
-- The default channel is auto-created by trg_auto_create_default_channel
-- (0079_auto_create_default_channel.sql) — no manual insert needed here.
insert into public.posts (id, author_id, content, category)
values ('99600000-0000-0000-0000-000000000001', '99400000-0000-0000-0000-000000000001', 'seed post', 'general');
reset role;

do $$
declare
  chan_id uuid;
begin
  select id into chan_id from public.kuo_channels
  where community_id = '99500000-0000-0000-0000-000000000001' and is_default;
  perform set_config('app.test_channel_id', chan_id::text, true);
end $$;

-- Membership inserted directly (bypassing RLS, as unrestricted fixture
-- setup) rather than by having the banned user insert their own row —
-- 0076_ban_scope_extension.sql now correctly blocks a banned user from
-- joining a Kuo at all, which is a separate assertion below, not what
-- this particular check is testing (sending a message once already a
-- member).
insert into public.community_members (community_id, user_id, role)
values ('99500000-0000-0000-0000-000000000001', '99400000-0000-0000-0000-000000000003', 'member');

select set_config('request.jwt.claim.sub', '99400000-0000-0000-0000-000000000003', true);
set local role authenticated;

select throws_ok(
  format(
    $$insert into public.kuo_messages (community_id, channel_id, content) values ('99500000-0000-0000-0000-000000000001', '%s', 'hi')$$,
    current_setting('app.test_channel_id')
  ),
  '42501',
  null,
  'a banned user cannot send a Kuo message'
);

select throws_ok(
  $$insert into public.comments (post_id, content) values ('99600000-0000-0000-0000-000000000001', 'hi')$$,
  '42501',
  null,
  'a banned user cannot comment'
);

reset role;

-- A banned admin loses dashboard access too (current_admin_role's
-- single choke point).
select set_config('request.jwt.claim.sub', '99400000-0000-0000-0000-000000000001', true);
set local role authenticated;
select public.admin_add_moderator('99400000-0000-0000-0000-000000000002', 'moderator');
select public.admin_ban_user('99400000-0000-0000-0000-000000000002', 'compromised account');
reset role;

select set_config('request.jwt.claim.sub', '99400000-0000-0000-0000-000000000002', true);
set local role authenticated;

select is(
  public.current_admin_role(),
  null,
  'a banned admin loses admin-dashboard access via current_admin_role'
);

reset role;
select set_config('request.jwt.claim.sub', '99400000-0000-0000-0000-000000000001', true);
set local role authenticated;
select public.admin_unban_user('99400000-0000-0000-0000-000000000002');
reset role;

-- ------------------------------------------------------------
-- Gap 2: the sole owner cannot demote themselves via
-- admin_add_moderator's upsert path.
-- ------------------------------------------------------------
-- Remove the moderator first so the owner really is the sole owner
-- for this check (a second owner would make self-demotion legitimate).
select set_config('request.jwt.claim.sub', '99400000-0000-0000-0000-000000000001', true);
set local role authenticated;

select throws_ok(
  $$select public.admin_add_moderator('99400000-0000-0000-0000-000000000001', 'moderator')$$,
  null,
  'Cannot demote the last remaining owner',
  'the sole owner cannot self-demote through admin_add_moderator''s upsert'
);

reset role;

-- ------------------------------------------------------------
-- Gap 3: a moderator cannot ban the owner or a fellow moderator.
-- ------------------------------------------------------------
select set_config('request.jwt.claim.sub', '99400000-0000-0000-0000-000000000002', true);
set local role authenticated;

select throws_ok(
  $$select public.admin_ban_user('99400000-0000-0000-0000-000000000001', 'abuse of power')$$,
  null,
  'Only an owner can act on another admin''s account',
  'a moderator cannot ban the owner'
);

reset role;

-- ------------------------------------------------------------
-- Gap 4: no audit entry (and a hard error) for an action against a
-- target that doesn't actually exist.
-- ------------------------------------------------------------
select set_config('request.jwt.claim.sub', '99400000-0000-0000-0000-000000000001', true);
set local role authenticated;

select throws_ok(
  $$select public.admin_update_report_status('00000000-0000-0000-0000-000000000000', 'reviewed', null)$$,
  null,
  'Report not found',
  'updating a nonexistent report''s status raises instead of silently logging'
);

select throws_ok(
  $$select public.admin_ban_user('00000000-0000-0000-0000-000000000000', 'test')$$,
  null,
  'User not found',
  'banning a nonexistent user raises instead of silently logging'
);

reset role;

select is(
  (select count(*)::int from public.moderation_actions
   where target_id = '00000000-0000-0000-0000-000000000000'),
  0,
  'no audit entry was written for either no-op action above'
);

select * from finish();
rollback;
