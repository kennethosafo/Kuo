-- Coverage for 0091_admin_content_removal.sql: the admin_delete_post /
-- admin_delete_comment / admin_delete_kuo_message / admin_delete_event
-- RPCs. Until 0091 the dashboard could ban users but remove no content
-- at all. These check the admin gate, that each delete actually
-- persists, that every removal lands in the moderation_actions audit
-- log (with its reason), and that removing an already-gone target
-- raises instead of logging a no-op (0075's FOUND-check convention).
begin;
select plan(20);

insert into auth.users (id) values
  ('9b100000-0000-0000-0000-000000000001'), -- owner (acts as admin throughout)
  ('9b100000-0000-0000-0000-000000000002'), -- plain user (non-admin)
  ('9b100000-0000-0000-0000-000000000003'); -- content author
insert into public.profiles (id, full_name, year_level, school, is_official)
values
  ('9b100000-0000-0000-0000-000000000001', 'Owner', 'Year 2', 'Test University', false),
  ('9b100000-0000-0000-0000-000000000002', 'Plain User', 'Year 2', 'Test University', false),
  ('9b100000-0000-0000-0000-000000000003', 'Author', 'Year 2', 'Test University', false);
insert into public.admin_users (id, role) values ('9b100000-0000-0000-0000-000000000001', 'owner');

select set_config('request.jwt.claim.role', 'authenticated', true);

-- The Kuo is created as the owner (any authenticated user can create
-- one); the default channel is auto-created by
-- trg_auto_create_default_channel (0079) — no manual insert needed.
select set_config('request.jwt.claim.sub', '9b100000-0000-0000-0000-000000000001', true);
set local role authenticated;
insert into public.communities (id, name, description)
values ('9b200000-0000-0000-0000-000000000001', 'Test Kuo', 'fixture');
reset role;

do $$
declare
  chan_id uuid;
begin
  select id into chan_id from public.kuo_channels
  where community_id = '9b200000-0000-0000-0000-000000000001' and is_default;
  perform set_config('app.test_channel_id', chan_id::text, true);
end $$;

-- Membership inserted directly (unrestricted fixture setup), same as
-- 14/15 — the author's own join isn't the thing under test.
insert into public.community_members (community_id, user_id, role)
values ('9b200000-0000-0000-0000-000000000001', '9b100000-0000-0000-0000-000000000003', 'member');

-- One of each content type, all by the author through the normal
-- client insert paths.
select set_config('request.jwt.claim.sub', '9b100000-0000-0000-0000-000000000003', true);
set local role authenticated;
insert into public.posts (id, author_id, content, category, image_url)
values ('9b300000-0000-0000-0000-000000000001', '9b100000-0000-0000-0000-000000000003', 'reported post', 'general', 'https://example.com/p.jpg');
insert into public.comments (id, post_id, content)
values ('9b400000-0000-0000-0000-000000000001', '9b300000-0000-0000-0000-000000000001', 'reported comment');
insert into public.kuo_messages (id, community_id, channel_id, content)
values ('9b500000-0000-0000-0000-000000000001', '9b200000-0000-0000-0000-000000000001', current_setting('app.test_channel_id')::uuid, 'reported message');
insert into public.events (id, title, location, start_time, school, creator_id)
values ('9b600000-0000-0000-0000-000000000001', 'Reported Event', 'Campus', now() + interval '1 day', 'Test University', '9b100000-0000-0000-0000-000000000003');

-- A non-admin cannot call any of the four removal RPCs.
select set_config('request.jwt.claim.sub', '9b100000-0000-0000-0000-000000000002', true);

select throws_ok(
  $$select public.admin_delete_post('9b300000-0000-0000-0000-000000000001')$$,
  null,
  'Not an admin',
  'a non-admin cannot remove a post'
);

select throws_ok(
  $$select public.admin_delete_comment('9b400000-0000-0000-0000-000000000001')$$,
  null,
  'Not an admin',
  'a non-admin cannot remove a comment'
);

select throws_ok(
  $$select public.admin_delete_kuo_message('9b500000-0000-0000-0000-000000000001')$$,
  null,
  'Not an admin',
  'a non-admin cannot remove a Kuo message'
);

select throws_ok(
  $$select public.admin_delete_event('9b600000-0000-0000-0000-000000000001')$$,
  null,
  'Not an admin',
  'a non-admin cannot remove an event'
);

-- The admin can remove each content type, and the delete actually
-- persists (the reason param flows into the audit log on the post).
-- The comment goes FIRST: comments cascade with their post, so
-- deleting the post first would take the comment fixture with it.
select set_config('request.jwt.claim.sub', '9b100000-0000-0000-0000-000000000001', true);

select lives_ok(
  $$select public.admin_delete_comment('9b400000-0000-0000-0000-000000000001')$$,
  'an admin can remove a comment'
);

select lives_ok(
  $$select public.admin_delete_post('9b300000-0000-0000-0000-000000000001', 'harassment')$$,
  'an admin can remove a post'
);

select lives_ok(
  $$select public.admin_delete_kuo_message('9b500000-0000-0000-0000-000000000001')$$,
  'an admin can remove a Kuo message'
);

select lives_ok(
  $$select public.admin_delete_event('9b600000-0000-0000-0000-000000000001')$$,
  'an admin can remove an event'
);

reset role;

-- The comment was removed directly above (before its post, so the
-- post cascade isn't what got it) — what matters is that each target
-- table no longer holds the removed content.
select is(
  (select count(*)::int from public.comments where id = '9b400000-0000-0000-0000-000000000001'),
  0,
  'the comment is actually gone'
);

select is(
  (select count(*)::int from public.posts where id = '9b300000-0000-0000-0000-000000000001'),
  0,
  'the post is actually gone, not a silent no-op'
);

select is(
  (select count(*)::int from public.kuo_messages where id = '9b500000-0000-0000-0000-000000000001'),
  0,
  'the Kuo message is actually gone'
);

select is(
  (select count(*)::int from public.events where id = '9b600000-0000-0000-0000-000000000001'),
  0,
  'the event is actually gone'
);

-- Every removal was written to the audit log with actor, action,
-- target, and (for the post) the reason the admin passed.
select is(
  (select count(*)::int from public.moderation_actions
   where action = 'delete_post' and target_type = 'post' and target_id = '9b300000-0000-0000-0000-000000000001'
     and actor_id = '9b100000-0000-0000-0000-000000000001' and reason = 'harassment'),
  1,
  'the post removal was written to the audit log with its reason'
);

select is(
  (select count(*)::int from public.moderation_actions
   where action = 'delete_comment' and target_type = 'comment' and target_id = '9b400000-0000-0000-0000-000000000001'
     and actor_id = '9b100000-0000-0000-0000-000000000001'),
  1,
  'the comment removal was written to the audit log'
);

select is(
  (select count(*)::int from public.moderation_actions
   where action = 'delete_kuo_message' and target_type = 'kuo_message' and target_id = '9b500000-0000-0000-0000-000000000001'
     and actor_id = '9b100000-0000-0000-0000-000000000001'),
  1,
  'the Kuo message removal was written to the audit log'
);

select is(
  (select count(*)::int from public.moderation_actions
   where action = 'delete_event' and target_type = 'event' and target_id = '9b600000-0000-0000-0000-000000000001'
     and actor_id = '9b100000-0000-0000-0000-000000000001'),
  1,
  'the event removal was written to the audit log'
);

-- Removing an already-removed target raises rather than logging a
-- no-op that never happened.
set local role authenticated;

select throws_ok(
  $$select public.admin_delete_post('9b300000-0000-0000-0000-000000000001')$$,
  null,
  'Post not found',
  'removing an already-removed post raises'
);

select throws_ok(
  $$select public.admin_delete_comment('9b400000-0000-0000-0000-000000000001')$$,
  null,
  'Comment not found',
  'removing an already-removed comment raises'
);

select throws_ok(
  $$select public.admin_delete_kuo_message('9b500000-0000-0000-0000-000000000001')$$,
  null,
  'Kuo message not found',
  'removing an already-removed Kuo message raises'
);

select throws_ok(
  $$select public.admin_delete_event('9b600000-0000-0000-0000-000000000001')$$,
  null,
  'Event not found',
  'removing an already-removed event raises'
);

reset role;

select * from finish();
rollback;
