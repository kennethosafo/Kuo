-- Regression test for the "action" half of blocking (0066): forming a
-- block must clean up any existing connection, and blocked users must
-- be unable to form new connections, DMs, or messages with the
-- blocker (or vice versa) — without breaking the same actions between
-- two people who haven't blocked each other.
begin;
select plan(8);

insert into auth.users (id) values
  ('e0000000-0000-0000-0000-000000000001'),
  ('e0000000-0000-0000-0000-000000000002'),
  ('e0000000-0000-0000-0000-000000000003');
insert into public.profiles (id, full_name, year_level, school, is_official)
values
  ('e0000000-0000-0000-0000-000000000001', 'Alice', 'Year 2', 'Test University', false),
  ('e0000000-0000-0000-0000-000000000002', 'Bob', 'Year 2', 'Test University', false),
  ('e0000000-0000-0000-0000-000000000003', 'Carol', 'Year 2', 'Test University', false);

-- Alice and Bob become connected, and start a DM, before any block.
select set_config('request.jwt.claim.sub', 'e0000000-0000-0000-0000-000000000001', true);
select set_config('request.jwt.claim.role', 'authenticated', true);
set local role authenticated;
select public.send_connection_request('e0000000-0000-0000-0000-000000000002');
select public.get_or_create_dm('e0000000-0000-0000-0000-000000000002');
reset role;

select set_config('request.jwt.claim.sub', 'e0000000-0000-0000-0000-000000000002', true);
set local role authenticated;
select public.respond_connection_request(
  (select id from public.connections where requester_id = 'e0000000-0000-0000-0000-000000000001'),
  true
);
reset role;

-- Alice blocks Bob.
select set_config('request.jwt.claim.sub', 'e0000000-0000-0000-0000-000000000001', true);
set local role authenticated;
select public.block_user('e0000000-0000-0000-0000-000000000002');
reset role;

select is(
  (select count(*)::int from public.connections
   where (requester_id = 'e0000000-0000-0000-0000-000000000001' and addressee_id = 'e0000000-0000-0000-0000-000000000002')
      or (requester_id = 'e0000000-0000-0000-0000-000000000002' and addressee_id = 'e0000000-0000-0000-0000-000000000001')),
  0,
  'block_user deletes the existing accepted connection between blocker and blocked'
);

select set_config('request.jwt.claim.sub', 'e0000000-0000-0000-0000-000000000002', true);
set local role authenticated;

select throws_ok(
  $$select public.send_connection_request('e0000000-0000-0000-0000-000000000001')$$,
  null,
  'You cannot connect with this user',
  'the blocked user cannot send a new connection request to the blocker'
);

select throws_ok(
  $$select public.get_or_create_dm('e0000000-0000-0000-0000-000000000001')$$,
  null,
  'Cannot start a conversation with this user',
  'the blocked user cannot start a new DM conversation with the blocker'
);

reset role;

-- The pre-block DM conversation still exists (only new conversation
-- creation is blocked) — a new message into it must still fail.
do $$
declare
  conv_id uuid;
begin
  select cp.conversation_id into conv_id
  from public.conversation_participants cp
  where cp.user_id = 'e0000000-0000-0000-0000-000000000001'
  limit 1;
  perform set_config('app.test_conv_id', conv_id::text, true);
end $$;

select set_config('request.jwt.claim.sub', 'e0000000-0000-0000-0000-000000000002', true);
set local role authenticated;

select throws_ok(
  format(
    $$insert into public.messages (conversation_id, content) values ('%s', 'hello after block')$$,
    current_setting('app.test_conv_id')
  ),
  '42501',
  null,
  'a blocked party cannot send a new message into a pre-existing conversation'
);

reset role;

-- Unrelated pair (Alice/Carol, no block) must be completely unaffected.
select set_config('request.jwt.claim.sub', 'e0000000-0000-0000-0000-000000000001', true);
set local role authenticated;

select lives_ok(
  $$select public.send_connection_request('e0000000-0000-0000-0000-000000000003')$$,
  'an unrelated, unblocked pair can still send connection requests normally'
);

select lives_ok(
  $$select public.get_or_create_dm('e0000000-0000-0000-0000-000000000003')$$,
  'an unrelated, unblocked pair can still start a DM normally'
);

reset role;

-- blocks_with_profile: Alice sees Bob in her own blocked list...
select set_config('request.jwt.claim.sub', 'e0000000-0000-0000-0000-000000000001', true);
set local role authenticated;

select is(
  (select blocked_full_name from public.blocks_with_profile where blocked_id = 'e0000000-0000-0000-0000-000000000002'),
  'Bob',
  'blocks_with_profile shows the blocked user''s profile info to the blocker'
);

reset role;

-- ...but Bob (the blocked party) cannot see that he's on anyone's list.
select set_config('request.jwt.claim.sub', 'e0000000-0000-0000-0000-000000000002', true);
set local role authenticated;

select is(
  (select count(*)::int from public.blocks_with_profile),
  0,
  'blocks_with_profile never reveals to a blocked user that they were blocked'
);

select * from finish();
rollback;
