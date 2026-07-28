-- Coverage for 0088_update_post_invariants.sql: update_post (0080)
-- bypassed the INSERT trigger's "confession ⇒ anonymous" forcing and
-- let authors rewrite poll_options after votes were cast. Also pins
-- the new audio strip: anonymous posts carry no voice notes on either
-- the INSERT or the edit path.
begin;
select plan(7);

insert into auth.users (id) values
  ('99260000-0000-0000-0000-000000000001'), -- post author
  ('99260000-0000-0000-0000-000000000002'); -- poll voter
insert into public.profiles (id, full_name, year_level, school, is_official)
values
  ('99260000-0000-0000-0000-000000000001', 'Author', 'Year 2', 'Test University', false),
  ('99260000-0000-0000-0000-000000000002', 'Voter', 'Year 2', 'Test University', false);

select set_config('request.jwt.claim.role', 'authenticated', true);
select set_config('request.jwt.claim.sub', '99260000-0000-0000-0000-000000000001', true);
set local role authenticated;

-- A normal post the author will try to edit into a non-anonymous
-- confession, and a poll post.
insert into public.posts (id, content, category)
values ('99260000-0000-0000-0000-0000000000b1', 'ordinary post', 'general');
insert into public.posts (id, content, category, poll_options)
values ('99260000-0000-0000-0000-0000000000b2', 'poll post', 'general', '["Yes", "No"]'::jsonb);

-- 1. The 0088 exploit: edit into a non-anonymous confession. The call
-- itself succeeds (editing category is legitimate), but the server
-- must force anonymity back on.
select lives_ok(
  $$select public.update_post(
      '99260000-0000-0000-0000-0000000000b1',
      'edited into a confession', null, false, 'confession', null, null, null, null)$$,
  'editing a post into the confession category is allowed'
);

-- posts has no SELECT policy by design (reads go through feed_posts),
-- so assertions against the raw table run as superuser (reset role).
reset role;
select is(
  (select is_anonymous from public.posts where id = '99260000-0000-0000-0000-0000000000b1'),
  true,
  '...but the server forces is_anonymous back on — a non-anonymous confession is impossible'
);

-- 2. Anonymous posts carry no audio, even when a hand-crafted call
-- attaches it on edit.
set local role authenticated;
select lives_ok(
  $$select public.update_post(
      '99260000-0000-0000-0000-0000000000b1',
      'x', null, true, 'general', null, null, 'https://example.com/voice.m4a', 12)$$,
  'an edit attaching a voice note to an anonymous post is accepted'
);

reset role;
select is(
  (select audio_url from public.posts where id = '99260000-0000-0000-0000-0000000000b1'),
  null,
  '...but audio_url is stripped because the post is anonymous'
);

-- 3. Poll tampering: a vote exists, so changing the options must fail.
select set_config('request.jwt.claim.sub', '99260000-0000-0000-0000-000000000002', true);
set local role authenticated;
insert into public.poll_votes (post_id, user_id, selected_option)
values ('99260000-0000-0000-0000-0000000000b2', '99260000-0000-0000-0000-000000000002', 0);
reset role;

select set_config('request.jwt.claim.sub', '99260000-0000-0000-0000-000000000001', true);
set local role authenticated;

select throws_ok(
  $$select public.update_post(
      '99260000-0000-0000-0000-0000000000b2',
      'poll post', null, false, 'general', null, '["Yes", "No", "Rigged"]'::jsonb, null, null)$$,
  null,
  'Poll options cannot be changed after votes have been cast',
  'poll options are frozen once a vote exists'
);

-- ...but editing the caption with UNCHANGED options still works.
select lives_ok(
  $$select public.update_post(
      '99260000-0000-0000-0000-0000000000b2',
      'poll post (edited caption)', null, false, 'general', null, '["Yes", "No"]'::jsonb, null, null)$$,
  'editing a voted poll''s content with unchanged options still works'
);

-- 4. The INSERT path strips audio on anonymous posts too (a raw
-- insert bypassing the composer, which never offers the mic there).
insert into public.posts (id, content, is_anonymous, audio_url, audio_duration_seconds)
values ('99260000-0000-0000-0000-0000000000b3', 'anon with smuggled voice', true, 'https://example.com/voice.m4a', 12);

reset role;
select is(
  (select audio_url from public.posts where id = '99260000-0000-0000-0000-0000000000b3'),
  null,
  'a hand-crafted anonymous insert with a voice note has it stripped by the trigger'
);

select * from finish();
rollback;
