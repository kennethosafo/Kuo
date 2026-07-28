-- Coverage for 0093_delete_account.sql: delete_account() RPC. It takes
-- no user-id parameter (the target is always auth.uid()), so the
-- self-only property is pinned here not by attempting to pass someone
-- else's id — there is nowhere to pass it — but by confirming the
-- second fixture user's row, profile and files all survive the first
-- user's deletion untouched.
begin;
select plan(10);

insert into auth.users (id) values
  ('99310000-0000-0000-0000-000000000001'), -- deleting user
  ('99310000-0000-0000-0000-000000000002'); -- bystander
insert into public.profiles (id, full_name, year_level, school, is_official, upload_token)
values
  ('99310000-0000-0000-0000-000000000001', 'Deleting User', 'Year 1', 'Test University', false, 'aa310000-0000-0000-0000-000000000001'),
  ('99310000-0000-0000-0000-000000000002', 'Bystander', 'Year 1', 'Test University', false, 'aa310000-0000-0000-0000-000000000002');

-- Fixtures for the deleting user, as that user (the posts/messages
-- snapshot triggers read auth.uid(), so plain superuser inserts would
-- null out author_id/sender_id).
select set_config('request.jwt.claim.role', 'authenticated', true);
select set_config('request.jwt.claim.sub', '99310000-0000-0000-0000-000000000001', true);
set local role authenticated;

insert into public.posts (content) values ('goodbye world');

-- conversations/conversation_participants have no client insert
-- policy at all (0011 — both rows come from get_or_create_dm only),
-- so build the DM fixture the same way the app does.
select public.get_or_create_dm('99310000-0000-0000-0000-000000000002') as conv_id \gset

insert into public.messages (conversation_id, media_path, media_type)
values (:'conv_id', (:'conv_id')::text || '/view-once.jpg', 'image');

reset role;

-- Storage fixtures across both path conventions (inserted directly —
-- policy coverage for uploads lives in 28_*; this test only cares
-- about what the RPC removes).
insert into storage.objects (bucket_id, name) values
  ('post-images', 'aa310000-0000-0000-0000-000000000001/photo.jpg'),
  ('avatars', 'aa310000-0000-0000-0000-000000000001/avatar.jpg'),
  ('voice-notes', 'aa310000-0000-0000-0000-000000000001/note.m4a'),
  ('chat-media', (:'conv_id')::text || '/view-once.jpg'),
  ('post-images', 'aa310000-0000-0000-0000-000000000002/bystander-photo.jpg');

-- With no sub claim there is no caller at all: the function refuses
-- rather than guessing. (The fixture section above set a sub claim;
-- clear it first.)
select set_config('request.jwt.claim.sub', '', true);
set local role authenticated;

select throws_ok(
  $$select public.delete_account()$$,
  'Not authenticated',
  'an unauthenticated call is rejected'
);

reset role;

-- The actual deletion, as the deleting user.
select set_config('request.jwt.claim.sub', '99310000-0000-0000-0000-000000000001', true);
set local role authenticated;

select lives_ok(
  $$select public.delete_account()$$,
  'a user can delete their own account'
);

reset role;

select is(
  (select count(*)::int from auth.users where id = '99310000-0000-0000-0000-000000000001'),
  0,
  'the auth.users row is gone'
);

select is(
  (select count(*)::int from public.profiles where id = '99310000-0000-0000-0000-000000000001'),
  0,
  'the profile cascaded away with it'
);

select is(
  (select count(*)::int from public.posts where author_id = '99310000-0000-0000-0000-000000000001'),
  0,
  'the user''s posts cascaded away too'
);

select is(
  (select count(*)::int from storage.objects
    where (storage.foldername(name))[1] = 'aa310000-0000-0000-0000-000000000001'),
  0,
  'all upload_token-folder storage objects are gone'
);

select is(
  (select count(*)::int from storage.objects where bucket_id = 'chat-media'),
  0,
  'the user''s chat-media uploads are gone (conversation-id folder matched via media_path)'
);

select is(
  (select count(*)::int from auth.users where id = '99310000-0000-0000-0000-000000000002'),
  1,
  'the other user''s auth.users row is untouched (self-only: there is no id parameter to abuse)'
);

select is(
  (select count(*)::int from public.profiles where id = '99310000-0000-0000-0000-000000000002'),
  1,
  'the other user''s profile is untouched'
);

select is(
  (select count(*)::int from storage.objects
    where (storage.foldername(name))[1] = 'aa310000-0000-0000-0000-000000000002'),
  1,
  'the other user''s storage objects are untouched'
);

select * from finish();
rollback;
