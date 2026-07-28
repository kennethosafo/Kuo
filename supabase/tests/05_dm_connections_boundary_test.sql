-- IDOR boundary checks for DMs and Connections: an unrelated third
-- party must not be able to read another pair's conversation, respond
-- to a connection request that wasn't sent to them, or read a
-- connection row they're not a party to.
begin;
select plan(5);

insert into auth.users (id) values
  ('aaaaaaaa-0000-0000-0000-000000000001'),
  ('aaaaaaaa-0000-0000-0000-000000000002'),
  ('aaaaaaaa-0000-0000-0000-000000000003');
insert into public.profiles (id, full_name, year_level, school, is_official)
values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'Alice', 'Year 2', 'Test University', false),
  ('aaaaaaaa-0000-0000-0000-000000000002', 'Bob', 'Year 2', 'Test University', false),
  ('aaaaaaaa-0000-0000-0000-000000000003', 'Carol (outsider)', 'Year 2', 'Test University', false);

-- Alice sends Bob a connection request.
select set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000001', true);
select set_config('request.jwt.claim.role', 'authenticated', true);
set local role authenticated;
select public.send_connection_request('aaaaaaaa-0000-0000-0000-000000000002');

-- Alice starts a DM with Bob.
select public.get_or_create_dm('aaaaaaaa-0000-0000-0000-000000000002');
reset role;

-- Capture the real request id as postgres before switching to Carol —
-- Carol's own SELECT on connections is already RLS-scoped to nothing,
-- which is a separate assertion below, not how she'd realistically
-- learn the id anyway (she'd guess/enumerate a uuid, not read it).
select id as req_id from public.connections
where requester_id = 'aaaaaaaa-0000-0000-0000-000000000001' \gset

-- Carol, an unrelated third party, tries to respond to Alice's
-- request to Bob — the function must reject it outright regardless of
-- what request_id she guesses/enumerates.
select set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000003', true);
set local role authenticated;
select throws_ok(
  format($$select public.respond_connection_request('%s', true)$$, :'req_id'),
  null,
  'Only the recipient can respond to this request',
  'an unrelated user cannot respond to a connection request that was not sent to them'
);

-- Carol cannot read Alice/Bob's connection row directly either.
select is(
  (select count(*)::int from public.connections
   where requester_id = 'aaaaaaaa-0000-0000-0000-000000000001' and addressee_id = 'aaaaaaaa-0000-0000-0000-000000000002'),
  0,
  'an unrelated user cannot read a connection row between two other users'
);

-- Carol cannot read the participant list of Alice/Bob's conversation.
select is(
  (select count(*)::int from public.conversation_participants cp
   join public.conversation_participants cp2 on cp2.conversation_id = cp.conversation_id
   where cp.user_id = 'aaaaaaaa-0000-0000-0000-000000000001' and cp2.user_id = 'aaaaaaaa-0000-0000-0000-000000000002'),
  0,
  'an unrelated user cannot see the participant list of a conversation they are not in'
);

reset role;
select is(
  (select status from public.connections
   where requester_id = 'aaaaaaaa-0000-0000-0000-000000000001' and addressee_id = 'aaaaaaaa-0000-0000-0000-000000000002'),
  'pending',
  'the connection request status was untouched by Carol''s blocked attempt'
);

select is(
  (select count(*)::int from public.conversation_participants cp
   where cp.conversation_id = (
     select cp2.conversation_id from public.conversation_participants cp2
     where cp2.user_id = 'aaaaaaaa-0000-0000-0000-000000000001'
     limit 1
   )),
  2,
  'the DM conversation genuinely has exactly Alice and Bob as participants'
);

select * from finish();
rollback;
