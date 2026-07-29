-- Coverage for 0103_shared_qa_profile_messages.sql: shared_profile_id
-- (Q&A card sharing) rides the existing participant/member boundaries
-- on BOTH messages and kuo_messages, and a deleted Q&A owner leaves
-- the message intact with its fallback content (on delete set null).
begin;
select plan(8);

insert into auth.users (id) values
  ('99410000-0000-0000-0000-000000000001'), -- sender / Kuo owner
  ('99410000-0000-0000-0000-000000000002'), -- DM partner
  ('99410000-0000-0000-0000-000000000003'), -- outsider / non-member
  ('99410000-0000-0000-0000-000000000004'); -- the Q&A owner being shared
insert into public.profiles (id, full_name, year_level, school, is_official)
values
  ('99410000-0000-0000-0000-000000000001', 'Sender', 'Year 1', 'Test University', false),
  ('99410000-0000-0000-0000-000000000002', 'Partner', 'Year 1', 'Test University', false),
  ('99410000-0000-0000-0000-000000000003', 'Outsider', 'Year 1', 'Test University', false),
  ('99410000-0000-0000-0000-000000000004', 'QA Owner', 'Year 1', 'Test University', false);

-- Fixtures as superuser for deterministic ids: a 1:1 DM between 01
-- and 02, and a Kuo owned by 01 (created through the authenticated
-- path so the auto-join + default-channel triggers fire — 0015/0079).
insert into public.conversations (id) values ('99410000-0000-0000-0000-0000000000c1');
insert into public.conversation_participants (conversation_id, user_id) values
  ('99410000-0000-0000-0000-0000000000c1', '99410000-0000-0000-0000-000000000001'),
  ('99410000-0000-0000-0000-0000000000c1', '99410000-0000-0000-0000-000000000002');

select set_config('request.jwt.claim.role', 'authenticated', true);
select set_config('request.jwt.claim.sub', '99410000-0000-0000-0000-000000000001', true);
set local role authenticated;
insert into public.communities (id, name) values ('99410000-0000-0000-0000-0000000000a1', 'Test Kuo 41');
-- kuo_messages.channel_id is NOT NULL and must belong to the same
-- community (0042), so fixture an explicit channel rather than relying
-- on the auto-created default one's random id.
insert into public.kuo_channels (id, community_id, name, type)
values ('99410000-0000-0000-0000-0000000000b1', '99410000-0000-0000-0000-0000000000a1', 'general', 'text');

-- DM side: participant sends + reads, outsider is locked out.
select lives_ok(
  $$insert into public.messages (conversation_id, content, shared_profile_id)
    values ('99410000-0000-0000-0000-0000000000c1', 'Ask me anything on Kuo', '99410000-0000-0000-0000-000000000004')$$,
  'a DM participant can send a Q&A card message'
);

select set_config('request.jwt.claim.sub', '99410000-0000-0000-0000-000000000002', true);
select is(
  (select count(*)::int from public.messages
   where conversation_id = '99410000-0000-0000-0000-0000000000c1' and shared_profile_id = '99410000-0000-0000-0000-000000000004'),
  1,
  'the other DM participant can read it'
);

select set_config('request.jwt.claim.sub', '99410000-0000-0000-0000-000000000003', true);
select is(
  (select count(*)::int from public.messages
   where conversation_id = '99410000-0000-0000-0000-0000000000c1'),
  0,
  'a non-participant sees nothing'
);

-- Kuo side: member sends + reads, non-member is locked out.
select set_config('request.jwt.claim.sub', '99410000-0000-0000-0000-000000000001', true);
select lives_ok(
  $$insert into public.kuo_messages (community_id, channel_id, content, shared_profile_id)
    values ('99410000-0000-0000-0000-0000000000a1', '99410000-0000-0000-0000-0000000000b1', 'Ask me anything on Kuo', '99410000-0000-0000-0000-000000000004')$$,
  'a Kuo member can send a Q&A card message'
);

select set_config('request.jwt.claim.sub', '99410000-0000-0000-0000-000000000003', true);
select is(
  (select count(*)::int from public.kuo_messages
   where community_id = '99410000-0000-0000-0000-0000000000a1'),
  0,
  'a non-member sees nothing in the Kuo'
);

select set_config('request.jwt.claim.sub', '99410000-0000-0000-0000-000000000001', true);
select is(
  (select count(*)::int from public.kuo_messages
   where community_id = '99410000-0000-0000-0000-0000000000a1' and shared_profile_id = '99410000-0000-0000-0000-000000000004'),
  1,
  'the member can read it'
);
reset role;

-- The Q&A owner deletes their account: both messages survive with
-- fallback content, reference nulled (on delete set null).
delete from public.profiles where id = '99410000-0000-0000-0000-000000000004';

select is(
  (select count(*)::int from public.messages
   where conversation_id = '99410000-0000-0000-0000-0000000000c1'
     and shared_profile_id is null
     and content = 'Ask me anything on Kuo'),
  1,
  'the DM survives with its fallback content after account deletion'
);

select is(
  (select count(*)::int from public.kuo_messages
   where community_id = '99410000-0000-0000-0000-0000000000a1'
     and shared_profile_id is null
     and content = 'Ask me anything on Kuo'),
  1,
  'the Kuo message survives with its fallback content too'
);

select * from finish();
rollback;
