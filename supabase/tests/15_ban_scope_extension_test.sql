-- Coverage for 0076_ban_scope_extension.sql's expanded ban surface,
-- plus proof that the explicitly-left-allowed cleanup actions really
-- do still work for a banned account.
begin;
select plan(12);

insert into auth.users (id) values
  ('99700000-0000-0000-0000-000000000001'), -- owner (bans people)
  ('99700000-0000-0000-0000-000000000002'), -- banned user
  ('99700000-0000-0000-0000-000000000003'); -- counterpart (DM/connection/voice)
insert into public.profiles (id, full_name, year_level, school, is_official)
values
  ('99700000-0000-0000-0000-000000000001', 'Owner', 'Year 2', 'Test University', false),
  ('99700000-0000-0000-0000-000000000002', 'Banned', 'Year 2', 'Test University', false),
  ('99700000-0000-0000-0000-000000000003', 'Counterpart', 'Year 2', 'Test University', false);

insert into public.admin_users (id, role) values ('99700000-0000-0000-0000-000000000001', 'owner');

-- Fixture: a public Kuo the banned user is already a member of
-- (inserted directly, unrestricted, as fixture setup — not the thing
-- under test), plus an existing post/story/DM/connection/voice channel
-- of theirs to exercise the "cleanup stays allowed" half.
select set_config('request.jwt.claim.sub', '99700000-0000-0000-0000-000000000001', true);
set local role authenticated;
insert into public.communities (id, name, description)
values ('99800000-0000-0000-0000-000000000001', 'Test Kuo', 'fixture');
-- The default (text) channel is auto-created by
-- trg_auto_create_default_channel (0079) — this adds a second,
-- non-default voice channel alongside it for the join_voice_channel
-- test below.
insert into public.kuo_channels (community_id, name, is_default, type, created_by)
values ('99800000-0000-0000-0000-000000000001', 'Voice', false, 'voice', '99700000-0000-0000-0000-000000000001');
reset role;

insert into public.community_members (community_id, user_id, role)
values ('99800000-0000-0000-0000-000000000001', '99700000-0000-0000-0000-000000000002', 'member');

select set_config('request.jwt.claim.sub', '99700000-0000-0000-0000-000000000002', true);
set local role authenticated;
insert into public.posts (id, author_id, content, category)
values ('99900000-0000-0000-0000-000000000001', '99700000-0000-0000-0000-000000000002', 'seed post', 'general');
insert into public.stories (id, author_id, image_url)
values ('99900000-0000-0000-0000-000000000002', '99700000-0000-0000-0000-000000000002', 'x.jpg');
reset role;

-- Ban them.
select set_config('request.jwt.claim.sub', '99700000-0000-0000-0000-000000000001', true);
set local role authenticated;
select public.admin_ban_user('99700000-0000-0000-0000-000000000002', 'test ban');
reset role;

select set_config('request.jwt.claim.sub', '99700000-0000-0000-0000-000000000002', true);
set local role authenticated;

-- ------------------------------------------------------------
-- Newly blocked.
-- ------------------------------------------------------------
select throws_ok(
  $$insert into public.stories (author_id, image_url) values ('99700000-0000-0000-0000-000000000002', 'y.jpg')$$,
  '42501', null, 'a banned user cannot post a story'
);

select throws_ok(
  $$insert into public.likes (post_id, user_id) values ('99900000-0000-0000-0000-000000000001', '99700000-0000-0000-0000-000000000002')$$,
  '42501', null, 'a banned user cannot like a post'
);

select throws_ok(
  $$insert into public.communities (name, description) values ('New Kuo', 'd')$$,
  '42501', null, 'a banned user cannot create a Kuo'
);

reset role;
select set_config('request.jwt.claim.sub', '99700000-0000-0000-0000-000000000003', true);
set local role authenticated;
insert into public.communities (id, name, description, visibility)
values ('99800000-0000-0000-0000-000000000002', 'Other Kuo', 'fixture', 'public');
reset role;

select set_config('request.jwt.claim.sub', '99700000-0000-0000-0000-000000000002', true);
set local role authenticated;
select throws_ok(
  $$insert into public.community_members (community_id, user_id, role) values ('99800000-0000-0000-0000-000000000002', '99700000-0000-0000-0000-000000000002', 'member')$$,
  '42501', null, 'a banned user cannot join another Kuo'
);

select throws_ok(
  $$select public.send_connection_request('99700000-0000-0000-0000-000000000003')$$,
  null, 'Banned accounts cannot send connection requests',
  'a banned user cannot send a connection request'
);

select throws_ok(
  $$select public.get_or_create_dm('99700000-0000-0000-0000-000000000003')$$,
  null, 'Banned accounts cannot start a new conversation',
  'a banned user cannot start a brand-new DM conversation'
);

reset role;

do $$
declare
  voice_chan_id uuid;
begin
  select id into voice_chan_id from public.kuo_channels
  where community_id = '99800000-0000-0000-0000-000000000001' and type = 'voice';
  perform set_config('app.test_voice_channel_id', voice_chan_id::text, true);
end $$;

select set_config('request.jwt.claim.sub', '99700000-0000-0000-0000-000000000002', true);
set local role authenticated;

select throws_ok(
  format($$select public.join_voice_channel('%s')$$, current_setting('app.test_voice_channel_id')),
  null, 'Banned accounts cannot join a voice channel',
  'a banned user cannot join a voice channel'
);

reset role;

-- ------------------------------------------------------------
-- Still allowed: cleanup and non-broadcast actions.
-- ------------------------------------------------------------
select set_config('request.jwt.claim.sub', '99700000-0000-0000-0000-000000000002', true);
set local role authenticated;

select lives_ok(
  $$delete from public.posts where id = '99900000-0000-0000-0000-000000000001'$$,
  'a banned user can still delete their own post'
);

select lives_ok(
  $$delete from public.community_members where community_id = '99800000-0000-0000-0000-000000000001' and user_id = '99700000-0000-0000-0000-000000000002'$$,
  'a banned user can still leave a Kuo'
);

reset role;

-- Reporting stays allowed.
select set_config('request.jwt.claim.sub', '99700000-0000-0000-0000-000000000002', true);
set local role authenticated;
select lives_ok(
  $$insert into public.reports (reported_user_id, reason) values ('99700000-0000-0000-0000-000000000001', 'genuine abuse')$$,
  'a banned user can still submit a report'
);
reset role;

-- ------------------------------------------------------------
-- A banned admin's own community-management RPCs are blocked too
-- (kick_community_member checked here as the representative case).
-- ------------------------------------------------------------
select set_config('request.jwt.claim.sub', '99700000-0000-0000-0000-000000000001', true);
set local role authenticated;
select public.admin_add_moderator('99700000-0000-0000-0000-000000000002', 'moderator');
select public.admin_add_moderator('99700000-0000-0000-0000-000000000003', 'moderator');
reset role;

insert into public.community_members (community_id, user_id, role)
values ('99800000-0000-0000-0000-000000000001', '99700000-0000-0000-0000-000000000003', 'member');

select set_config('request.jwt.claim.sub', '99700000-0000-0000-0000-000000000002', true);
set local role authenticated;
select throws_ok(
  $$select public.kick_community_member('99800000-0000-0000-0000-000000000001', '99700000-0000-0000-0000-000000000003')$$,
  null, 'Banned accounts cannot remove members',
  'a banned admin cannot kick a member through kick_community_member'
);
reset role;

select is(
  (select count(*)::int from public.community_members
   where community_id = '99800000-0000-0000-0000-000000000001' and user_id = '99700000-0000-0000-0000-000000000003'),
  1,
  'the target of the blocked kick attempt is still a member'
);

select * from finish();
rollback;
