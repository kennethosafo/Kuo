-- Coverage for 0081_shared_post_messages.sql: a message can carry a
-- shared_post_id, and if the shared post is later deleted the
-- reference goes null (on delete set null) rather than taking the
-- message down with it or leaving a dangling FK.
begin;
select plan(3);

insert into auth.users (id) values
  ('aa100000-0000-0000-0000-000000000001'),
  ('aa100000-0000-0000-0000-000000000002');
insert into public.profiles (id, full_name, year_level, school, is_official)
values
  ('aa100000-0000-0000-0000-000000000001', 'Sharer', 'Year 2', 'Test University', false),
  ('aa100000-0000-0000-0000-000000000002', 'Recipient', 'Year 2', 'Test University', false);

select set_config('request.jwt.claim.sub', 'aa100000-0000-0000-0000-000000000001', true);
select set_config('request.jwt.claim.role', 'authenticated', true);
set local role authenticated;

insert into public.posts (id, author_id, content, category)
values ('aa200000-0000-0000-0000-000000000001', 'aa100000-0000-0000-0000-000000000001', 'a shareable Kasa', 'general');

do $$
declare
  conv uuid;
begin
  select public.get_or_create_dm('aa100000-0000-0000-0000-000000000002') into conv;
  perform set_config('app.test_conv_id', conv::text, true);
  insert into public.messages (conversation_id, content, shared_post_id)
  values (conv, 'Shared a Kasa', 'aa200000-0000-0000-0000-000000000001');
end $$;

select is(
  (select shared_post_id from public.messages
   where conversation_id = current_setting('app.test_conv_id')::uuid and shared_post_id is not null),
  'aa200000-0000-0000-0000-000000000001',
  'a message can carry a shared_post_id'
);

reset role;

-- Deleting the shared post must not take the message with it.
delete from public.posts where id = 'aa200000-0000-0000-0000-000000000001';

select is(
  (select count(*)::int from public.messages where conversation_id = current_setting('app.test_conv_id')::uuid),
  1,
  'the message survives after its shared post is deleted'
);

select is(
  (select shared_post_id from public.messages where conversation_id = current_setting('app.test_conv_id')::uuid),
  null,
  'shared_post_id goes null (on delete set null) rather than a dangling reference'
);

select * from finish();
rollback;
