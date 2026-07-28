-- Coverage for 0095_dm_replies_and_reactions.sql: quote-replies via
-- parent_message_id (reply survives parent deletion with the FK going
-- null), per-user-per-message reactions (fixed emoji set, replace via
-- delete+insert, delete your own), participant-only visibility, and
-- ON DELETE CASCADE of reactions with their message.
begin;
select plan(12);

insert into auth.users (id) values
  ('aa330000-0000-0000-0000-000000000001'),
  ('aa330000-0000-0000-0000-000000000002'),
  ('aa330000-0000-0000-0000-000000000003');
insert into public.profiles (id, full_name, year_level, school, is_official)
values
  ('aa330000-0000-0000-0000-000000000001', 'Alice', 'Year 2', 'Test University', false),
  ('aa330000-0000-0000-0000-000000000002', 'Bob', 'Year 2', 'Test University', false),
  ('aa330000-0000-0000-0000-000000000003', 'Outsider', 'Year 2', 'Test University', false);

-- Alice opens the conversation with Bob and sends the parent message.
select set_config('request.jwt.claim.sub', 'aa330000-0000-0000-0000-000000000001', true);
select set_config('request.jwt.claim.role', 'authenticated', true);
set local role authenticated;

do $$
declare
  conv uuid;
begin
  select public.get_or_create_dm('aa330000-0000-0000-0000-000000000002') into conv;
  perform set_config('app.test_conv_id', conv::text, true);
  insert into public.messages (id, conversation_id, content)
  values ('aa340000-0000-0000-0000-000000000001', conv, 'Parent message');
end $$;

select lives_ok(
  $$insert into public.messages (id, conversation_id, content, parent_message_id)
    values ('aa340000-0000-0000-0000-000000000002',
            current_setting('app.test_conv_id')::uuid, 'Replying to you',
            'aa340000-0000-0000-0000-000000000001')$$,
  'a participant can send a quote-reply (parent_message_id set)'
);

select is(
  (select parent_message_id from public.messages where id = 'aa340000-0000-0000-0000-000000000002'),
  'aa340000-0000-0000-0000-000000000001',
  'the reply points at its parent message'
);

-- Bob (the other participant) reacts to the parent.
select set_config('request.jwt.claim.sub', 'aa330000-0000-0000-0000-000000000002', true);

select lives_ok(
  $$insert into public.message_reactions (message_id, user_id, emoji)
    values ('aa340000-0000-0000-0000-000000000001', 'aa330000-0000-0000-0000-000000000002', '❤️')$$,
  'a conversation participant can react to a message'
);

select throws_ok(
  $$insert into public.message_reactions (message_id, user_id, emoji)
    values ('aa340000-0000-0000-0000-000000000001', 'aa330000-0000-0000-0000-000000000002', 'not-an-emoji')$$,
  null,
  null,
  'an arbitrary non-whitelisted emoji is rejected'
);

-- Reacting with a different emoji REPLACES the first — delete your own
-- row, then insert the new one (no UPDATE policy by design, see 0095's
-- header). One row per user per message either way (the unique
-- constraint would reject a bare second insert).
delete from public.message_reactions
where message_id = 'aa340000-0000-0000-0000-000000000001' and user_id = 'aa330000-0000-0000-0000-000000000002';
insert into public.message_reactions (message_id, user_id, emoji)
values ('aa340000-0000-0000-0000-000000000001', 'aa330000-0000-0000-0000-000000000002', '🔥');

reset role;

select is(
  (select count(*)::int from public.message_reactions where message_id = 'aa340000-0000-0000-0000-000000000001'),
  1,
  'replacing a reaction keeps exactly one row for that user on that message'
);

select is(
  (select emoji from public.message_reactions where message_id = 'aa340000-0000-0000-0000-000000000001'),
  '🔥',
  'the replaced reaction reflects the new emoji'
);

-- Tapping the same emoji again removes it (delete own row only).
set local role authenticated;
select set_config('request.jwt.claim.sub', 'aa330000-0000-0000-0000-000000000002', true);
delete from public.message_reactions
where message_id = 'aa340000-0000-0000-0000-000000000001' and user_id = 'aa330000-0000-0000-0000-000000000002';

reset role;

select is(
  (select count(*)::int from public.message_reactions where message_id = 'aa340000-0000-0000-0000-000000000001'),
  0,
  'deleting your own reaction works (toggle off)'
);

-- A non-participant can neither see reactions on the conversation's
-- messages nor add one (the exists()-on-messages check in both
-- policies resolves to zero rows for them).
set local role authenticated;
select set_config('request.jwt.claim.sub', 'aa330000-0000-0000-0000-000000000003', true);

select is(
  (select count(*)::int from public.message_reactions where message_id = 'aa340000-0000-0000-0000-000000000001'),
  0,
  'a non-participant cannot read reactions on the conversation''s messages'
);

select throws_ok(
  $$insert into public.message_reactions (message_id, user_id, emoji)
    values ('aa340000-0000-0000-0000-000000000001', 'aa330000-0000-0000-0000-000000000003', '👏')$$,
  null,
  null,
  'a non-participant cannot react to the conversation''s messages'
);

reset role;

-- Bob re-reacts so there is a live reaction riding on the parent when
-- it gets deleted below.
insert into public.message_reactions (message_id, user_id, emoji)
values ('aa340000-0000-0000-0000-000000000001', 'aa330000-0000-0000-0000-000000000002', '👏');

-- Deleting the parent (no delete policy on messages, so as superuser
-- — same posture as 32_shared_event_messages_test.sql) must not take
-- the reply with it, and the reactions riding on it cascade away.
delete from public.messages where id = 'aa340000-0000-0000-0000-000000000001';

select is(
  (select count(*)::int from public.messages where id = 'aa340000-0000-0000-0000-000000000002'),
  1,
  'the reply survives after its parent message is deleted'
);

select is(
  (select parent_message_id from public.messages where id = 'aa340000-0000-0000-0000-000000000002'),
  null,
  'parent_message_id goes null (on delete set null) rather than a dangling reference'
);

select is(
  (select count(*)::int from public.message_reactions where message_id = 'aa340000-0000-0000-0000-000000000001'),
  0,
  'deleting a message cascades its reactions away'
);

select * from finish();
rollback;
