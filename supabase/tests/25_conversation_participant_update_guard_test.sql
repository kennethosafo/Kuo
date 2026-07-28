-- Coverage for 0087_conversation_participant_update_guard.sql:
-- conversation_participants_update_own (0011) let a user rewrite ANY
-- column on their own participant row — including conversation_id,
-- which moved their membership into someone else's DM and passed
-- messages_select/insert_participant there (a leaked conversation id
-- was a permanent read+send key). The guard trigger now pins every
-- column except last_read_at.
begin;
select plan(4);

insert into auth.users (id) values
  ('99250000-0000-0000-0000-000000000001'),
  ('99250000-0000-0000-0000-000000000002'),
  ('99250000-0000-0000-0000-000000000003');
insert into public.profiles (id, full_name, year_level, school, is_official)
values
  ('99250000-0000-0000-0000-000000000001', 'Attacker', 'Year 1', 'Test University', false),
  ('99250000-0000-0000-0000-000000000002', 'Victim One', 'Year 1', 'Test University', false),
  ('99250000-0000-0000-0000-000000000003', 'Victim Two', 'Year 1', 'Test University', false);

-- Fixtures as superuser for deterministic ids: the attacker's own DM
-- (with Victim One), and a second conversation the attacker is NOT
-- part of — its id stands in for the "leaked" id the exploit needs.
-- The sub claim is set to Victim One for the message fixture because
-- set_message_sender (0011) overwrites sender_id from auth.uid().
select set_config('request.jwt.claim.role', 'authenticated', true);
select set_config('request.jwt.claim.sub', '99250000-0000-0000-0000-000000000002', true);

insert into public.conversations (id) values
  ('99250000-0000-0000-0000-0000000000c1'),
  ('99250000-0000-0000-0000-0000000000c2');
insert into public.conversation_participants (conversation_id, user_id) values
  ('99250000-0000-0000-0000-0000000000c1', '99250000-0000-0000-0000-000000000001'),
  ('99250000-0000-0000-0000-0000000000c1', '99250000-0000-0000-0000-000000000002'),
  ('99250000-0000-0000-0000-0000000000c2', '99250000-0000-0000-0000-000000000002'),
  ('99250000-0000-0000-0000-0000000000c2', '99250000-0000-0000-0000-000000000003');
insert into public.messages (conversation_id, sender_id, content) values
  ('99250000-0000-0000-0000-0000000000c2', '99250000-0000-0000-0000-000000000002', 'private fixture message');

select set_config('request.jwt.claim.sub', '99250000-0000-0000-0000-000000000001', true);
set local role authenticated;

-- The exploit: move the attacker's own participant row into the
-- victims' conversation. Must now be rejected by the guard trigger.
select throws_ok(
  $$update public.conversation_participants
    set conversation_id = '99250000-0000-0000-0000-0000000000c2'
    where user_id = '99250000-0000-0000-0000-000000000001'$$,
  null,
  'You can only update your own read timestamp',
  'a user cannot move their participant row into someone else''s conversation'
);

-- And the attacker still cannot read the victims' messages.
select is(
  (select count(*)::int from public.messages where conversation_id = '99250000-0000-0000-0000-0000000000c2'),
  0,
  'the attacker sees zero messages in the victims'' conversation after the rejected move'
);

-- The legitimate update path still works: bumping your own
-- last_read_at is the only client write to this table
-- (src/lib/messages.ts markConversationReadRequest).
select lives_ok(
  $$update public.conversation_participants set last_read_at = now()
    where user_id = '99250000-0000-0000-0000-000000000001'$$,
  'bumping your own last_read_at still works'
);

select isnt(
  (select last_read_at from public.conversation_participants
   where user_id = '99250000-0000-0000-0000-000000000001' limit 1),
  null,
  'the read timestamp actually persisted'
);
reset role;

select * from finish();
rollback;
