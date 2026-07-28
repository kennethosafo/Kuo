begin;
select plan(5);

insert into auth.users (id) values
  ('aa340000-0000-0000-0000-000000000001'),
  ('aa340000-0000-0000-0000-000000000002'),
  ('aa340000-0000-0000-0000-000000000003');
insert into public.profiles (id, full_name, year_level, school, is_official) values
  ('aa340000-0000-0000-0000-000000000001', 'Owner', 'Year 2', 'Test University', false),
  ('aa340000-0000-0000-0000-000000000002', 'Member', 'Year 2', 'Test University', false),
  ('aa340000-0000-0000-0000-000000000003', 'Outsider', 'Year 2', 'Test University', false);

select set_config('request.jwt.claim.sub', 'aa340000-0000-0000-0000-000000000001', true);
select set_config('request.jwt.claim.role', 'authenticated', true);
set local role authenticated;

insert into public.communities (id, name, description, created_by)
values ('aa340000-0000-0000-0000-000000000010', 'Reaction Kuo', 'Test', 'aa340000-0000-0000-0000-000000000001');

select set_config('request.jwt.claim.sub', 'aa340000-0000-0000-0000-000000000002', true);
insert into public.community_members (community_id, user_id, role) values
  ('aa340000-0000-0000-0000-000000000010', 'aa340000-0000-0000-0000-000000000002', 'member');

select set_config('request.jwt.claim.sub', 'aa340000-0000-0000-0000-000000000001', true);

insert into public.kuo_messages (id, community_id, channel_id, content)
values (
  'aa340000-0000-0000-0000-000000000012',
  'aa340000-0000-0000-0000-000000000010',
  (
    select id
    from public.kuo_channels
    where community_id = 'aa340000-0000-0000-0000-000000000010'
      and is_default = true
    limit 1
  ),
  'Hello'
);

select set_config('request.jwt.claim.sub', 'aa340000-0000-0000-0000-000000000002', true);
select lives_ok(
  $$insert into public.kuo_message_reactions (message_id, user_id, emoji)
    values ('aa340000-0000-0000-0000-000000000012', 'aa340000-0000-0000-0000-000000000002', '🔥')$$,
  'a Kuo member can react'
);
select is((select count(*)::int from public.kuo_message_reactions), 1, 'one reaction was stored');
select throws_ok(
  $$insert into public.kuo_message_reactions (message_id, user_id, emoji)
    values ('aa340000-0000-0000-0000-000000000012', 'aa340000-0000-0000-0000-000000000002', 'bad')$$,
  null, null, 'arbitrary emoji is rejected'
);

select set_config('request.jwt.claim.sub', 'aa340000-0000-0000-0000-000000000003', true);
select is((select count(*)::int from public.kuo_message_reactions), 0, 'a non-member cannot read reactions');
select throws_ok(
  $$insert into public.kuo_message_reactions (message_id, user_id, emoji)
    values ('aa340000-0000-0000-0000-000000000012', 'aa340000-0000-0000-0000-000000000003', '👏')$$,
  null, null, 'a non-member cannot react'
);

select * from finish();
rollback;
