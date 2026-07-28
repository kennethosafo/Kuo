-- Coverage for 0094_shared_event_messages.sql, mirroring
-- 20_shared_post_messages_test.sql: a message can carry a
-- shared_event_id, read visibility follows normal DM participant
-- rules, and if the shared event is later deleted the reference goes
-- null (on delete set null) rather than taking the message down with
-- it or leaving a dangling FK — the fallback content keeps the row
-- valid against messages_content_or_media_check.
begin;
select plan(6);

insert into auth.users (id) values
  ('aa320000-0000-0000-0000-000000000001'),
  ('aa320000-0000-0000-0000-000000000002'),
  ('aa320000-0000-0000-0000-000000000003');
insert into public.profiles (id, full_name, year_level, school, is_official)
values
  ('aa320000-0000-0000-0000-000000000001', 'Sharer', 'Year 2', 'Test University', false),
  ('aa320000-0000-0000-0000-000000000002', 'Recipient', 'Year 2', 'Test University', false),
  ('aa320000-0000-0000-0000-000000000003', 'Outsider', 'Year 2', 'Test University', false);

select set_config('request.jwt.claim.sub', 'aa320000-0000-0000-0000-000000000001', true);
select set_config('request.jwt.claim.role', 'authenticated', true);
set local role authenticated;

insert into public.events (id, title, location, start_time, school, creator_id)
values ('aa330000-0000-0000-0000-000000000001', 'A shareable event', 'Campus', now() + interval '1 day', 'Test University', 'aa320000-0000-0000-0000-000000000001');

do $$
declare
  conv uuid;
begin
  select public.get_or_create_dm('aa320000-0000-0000-0000-000000000002') into conv;
  perform set_config('app.test_conv_id', conv::text, true);
  insert into public.messages (conversation_id, content, shared_event_id)
  values (conv, 'Shared an event', 'aa330000-0000-0000-0000-000000000001');
end $$;

select is(
  (select shared_event_id from public.messages
   where conversation_id = current_setting('app.test_conv_id')::uuid and shared_event_id is not null),
  'aa330000-0000-0000-0000-000000000001',
  'a conversation participant can send a message carrying a shared_event_id'
);

-- The recipient reads the same message (normal DM participant
-- visibility, nothing shared-event-specific).
select set_config('request.jwt.claim.sub', 'aa320000-0000-0000-0000-000000000002', true);
select is(
  (select count(*)::int from public.messages
   where conversation_id = current_setting('app.test_conv_id')::uuid and shared_event_id is not null),
  1,
  'the other participant can read the shared-event message'
);

-- An unrelated third party sees nothing.
select set_config('request.jwt.claim.sub', 'aa320000-0000-0000-0000-000000000003', true);
select is(
  (select count(*)::int from public.messages
   where conversation_id = current_setting('app.test_conv_id')::uuid),
  0,
  'a non-participant cannot read the shared-event message'
);

reset role;

-- Deleting the shared event must not take the message with it.
delete from public.events where id = 'aa330000-0000-0000-0000-000000000001';

select is(
  (select count(*)::int from public.messages where conversation_id = current_setting('app.test_conv_id')::uuid),
  1,
  'the message survives after its shared event is deleted'
);

select is(
  (select shared_event_id from public.messages where conversation_id = current_setting('app.test_conv_id')::uuid),
  null,
  'shared_event_id goes null (on delete set null) rather than a dangling reference'
);

select is(
  (select content from public.messages where conversation_id = current_setting('app.test_conv_id')::uuid),
  'Shared an event',
  'the fallback content survives, keeping the row valid against messages_content_or_media_check'
);

select * from finish();
rollback;
