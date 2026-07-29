-- Coverage for 0102_group_dms.sql: group creation (min size, cap,
-- dedupe/self-exclusion), participant visibility boundaries, member
-- add (participant-only, no duplicates), leaving (groups only — a
-- 1:1 participant row can never be deleted), and the preview view's
-- group_title/member_count columns.
begin;
select plan(19);

insert into auth.users (id) values
  ('aa400000-0000-0000-0000-000000000001'),
  ('aa400000-0000-0000-0000-000000000002'),
  ('aa400000-0000-0000-0000-000000000003'),
  ('aa400000-0000-0000-0000-000000000004'),
  ('aa400000-0000-0000-0000-000000000005');
insert into public.profiles (id, full_name, year_level, school, is_official)
values
  ('aa400000-0000-0000-0000-000000000001', 'Alice', 'Year 2', 'Test University', false),
  ('aa400000-0000-0000-0000-000000000002', 'Bob', 'Year 2', 'Test University', false),
  ('aa400000-0000-0000-0000-000000000003', 'Carol', 'Year 2', 'Test University', false),
  ('aa400000-0000-0000-0000-000000000004', 'Dave', 'Year 2', 'Test University', false),
  ('aa400000-0000-0000-0000-000000000005', 'Eve', 'Year 2', 'Test University', false);

-- Alice creates a named group with Bob and Carol.
select set_config('request.jwt.claim.sub', 'aa400000-0000-0000-0000-000000000001', true);
select set_config('request.jwt.claim.role', 'authenticated', true);
set local role authenticated;

select lives_ok(
  $$select public.create_group_conversation('The Boys', array[
    'aa400000-0000-0000-0000-000000000002',
    'aa400000-0000-0000-0000-000000000003'
  ]::uuid[])$$,
  'a member can create a named group conversation'
);

-- Stash the group id for the rest of the test, and drop a message in
-- so the non-member visibility checks below have something to hide.
do $$
declare
  conv uuid;
begin
  select id into conv from public.conversations where is_group and name = 'The Boys';
  perform set_config('app.test_group_id', conv::text, true);
  insert into public.messages (conversation_id, content) values (conv, 'first message');
end $$;

reset role;

select is(
  (select count(*)::int from public.conversation_participants
   where conversation_id = current_setting('app.test_group_id')::uuid),
  3,
  'the group has 3 participants (creator + 2 members)'
);

select is(
  (select is_group from public.conversations where id = current_setting('app.test_group_id')::uuid),
  true,
  'the conversation is flagged is_group'
);

select is(
  (select name from public.conversations where id = current_setting('app.test_group_id')::uuid),
  'The Boys',
  'the group name is stored'
);

-- Preview view, as Alice: name wins for the title, member_count is 3.
set local role authenticated;
select set_config('request.jwt.claim.sub', 'aa400000-0000-0000-0000-000000000001', true);

select is(
  (select group_title from public.conversations_with_preview
   where conversation_id = current_setting('app.test_group_id')::uuid),
  'The Boys',
  'preview group_title uses the explicit name when set'
);

select is(
  (select member_count::int from public.conversations_with_preview
   where conversation_id = current_setting('app.test_group_id')::uuid),
  3,
  'preview member_count counts all participants'
);

-- Eve is not a member: she sees zero messages and cannot send one.
select set_config('request.jwt.claim.sub', 'aa400000-0000-0000-0000-000000000005', true);

select is(
  (select count(*)::int from public.messages
   where conversation_id = current_setting('app.test_group_id')::uuid),
  0,
  'a non-member sees zero messages in the group'
);

select throws_ok(
  $$insert into public.messages (conversation_id, content)
    values (current_setting('app.test_group_id')::uuid, 'let me in')$$,
  null,
  null,
  'a non-member cannot send a message to the group'
);

-- ... and a non-member cannot add people either.
select throws_ok(
  $$select public.add_group_member(current_setting('app.test_group_id')::uuid,
    'aa400000-0000-0000-0000-000000000005')$$,
  null,
  null,
  'a non-participant cannot add members to the group'
);

-- Alice adds Dave; adding him twice is rejected.
select set_config('request.jwt.claim.sub', 'aa400000-0000-0000-0000-000000000001', true);

select lives_ok(
  $$select public.add_group_member(current_setting('app.test_group_id')::uuid,
    'aa400000-0000-0000-0000-000000000004')$$,
  'a member can add another person to the group'
);

reset role;

select is(
  (select count(*)::int from public.conversation_participants
   where conversation_id = current_setting('app.test_group_id')::uuid),
  4,
  'the added member is now a participant'
);

set local role authenticated;
select set_config('request.jwt.claim.sub', 'aa400000-0000-0000-0000-000000000001', true);

select throws_ok(
  $$select public.add_group_member(current_setting('app.test_group_id')::uuid,
    'aa400000-0000-0000-0000-000000000004')$$,
  null,
  null,
  'adding someone who is already a member is rejected'
);

-- Dave leaves: deleting his OWN participant row works for a group.
select set_config('request.jwt.claim.sub', 'aa400000-0000-0000-0000-000000000004', true);
delete from public.conversation_participants
where conversation_id = current_setting('app.test_group_id')::uuid
  and user_id = 'aa400000-0000-0000-0000-000000000004';

reset role;

select is(
  (select count(*)::int from public.conversation_participants
   where conversation_id = current_setting('app.test_group_id')::uuid),
  3,
  'a member can leave a group (delete own participant row)'
);

-- But the same delete on a 1:1 DM silently removes nothing (the
-- delete policy only covers is_group conversations — a dangling
-- 1-person DM would break the preview''s "other" join).
set local role authenticated;
select set_config('request.jwt.claim.sub', 'aa400000-0000-0000-0000-000000000001', true);

do $$
declare
  conv uuid;
begin
  select public.get_or_create_dm('aa400000-0000-0000-0000-000000000002') into conv;
  perform set_config('app.test_dm_id', conv::text, true);
end $$;

select set_config('request.jwt.claim.sub', 'aa400000-0000-0000-0000-000000000002', true);
delete from public.conversation_participants
where conversation_id = current_setting('app.test_dm_id')::uuid
  and user_id = 'aa400000-0000-0000-0000-000000000002';

reset role;

select is(
  (select count(*)::int from public.conversation_participants
   where conversation_id = current_setting('app.test_dm_id')::uuid),
  2,
  'a 1:1 DM participant row cannot be deleted'
);

-- Unnamed groups: name stores null and the title falls back to
-- comma-joined first names (alphabetical, up to 3 + "+N more").
set local role authenticated;
select set_config('request.jwt.claim.sub', 'aa400000-0000-0000-0000-000000000001', true);

do $$
declare
  conv uuid;
begin
  select public.create_group_conversation('', array[
    'aa400000-0000-0000-0000-000000000003',
    'aa400000-0000-0000-0000-000000000002'
  ]::uuid[]) into conv;
  perform set_config('app.test_unnamed_id', conv::text, true);
  select public.create_group_conversation(null, array[
    'aa400000-0000-0000-0000-000000000002',
    'aa400000-0000-0000-0000-000000000003',
    'aa400000-0000-0000-0000-000000000004',
    'aa400000-0000-0000-0000-000000000005'
  ]::uuid[]) into conv;
  perform set_config('app.test_big_unnamed_id', conv::text, true);
end $$;

reset role;

select is(
  (select name from public.conversations where id = current_setting('app.test_unnamed_id')::uuid),
  null,
  'an empty group name is stored as null'
);

set local role authenticated;
select set_config('request.jwt.claim.sub', 'aa400000-0000-0000-0000-000000000001', true);

select is(
  (select group_title from public.conversations_with_preview
   where conversation_id = current_setting('app.test_unnamed_id')::uuid),
  'Bob, Carol',
  'an unnamed group title falls back to comma-joined first names'
);

select is(
  (select group_title from public.conversations_with_preview
   where conversation_id = current_setting('app.test_big_unnamed_id')::uuid),
  'Bob, Carol, Dave +1 more',
  'the fallback title caps at 3 names plus "+N more"'
);

-- Size invariants: fewer than 2 OTHER members is a DM, not a group;
-- more than 20 total participants is a Kuo, not a group DM.
select throws_ok(
  $$select public.create_group_conversation('Just us', array[
    'aa400000-0000-0000-0000-000000000002'
  ]::uuid[])$$,
  null,
  null,
  'a group with only one other member is rejected'
);

select throws_ok(
  $$select public.create_group_conversation('Too big',
    (select array_agg(gen_random_uuid()) from generate_series(1, 20)))$$,
  null,
  null,
  'a group over the 20-member cap is rejected'
);

reset role;

select * from finish();
rollback;
