-- events_feed: a blocked person's events must not appear, since
-- "Block" is reachable from the event menu (creator_id is exposed
-- there, unlike posts) and it would be inconsistent for that action
-- to hide everything else but leave their events visible.
begin;
select plan(1);

insert into auth.users (id) values
  ('55500000-0000-0000-0000-000000000001'),
  ('55500000-0000-0000-0000-000000000002');
insert into public.profiles (id, full_name, year_level, school, is_official)
values
  ('55500000-0000-0000-0000-000000000001', 'Blocker', 'Year 2', 'Test University', false),
  ('55500000-0000-0000-0000-000000000002', 'Event Creator', 'Year 2', 'Test University', false);

select set_config('request.jwt.claim.sub', '55500000-0000-0000-0000-000000000002', true);
select set_config('request.jwt.claim.role', 'authenticated', true);
set local role authenticated;
insert into public.events (title, location, start_time, school)
values ('A campus event', 'Main Hall', now() + interval '1 day', 'Test University');

reset role;
insert into public.blocks (blocker_id, blocked_id)
values ('55500000-0000-0000-0000-000000000001', '55500000-0000-0000-0000-000000000002');

select set_config('request.jwt.claim.sub', '55500000-0000-0000-0000-000000000001', true);
set local role authenticated;

select is(
  (select count(*)::int from public.events_feed where title = 'A campus event'),
  0,
  'a blocked person''s event does not appear in events_feed for the blocker'
);

select * from finish();
rollback;
