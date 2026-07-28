-- Coverage for 0089_delete_post_unlike_delete_event_rpcs.sql. posts,
-- likes, and events have no SELECT policy on the raw table, and
-- Postgres requires a DELETE target to satisfy SELECT visibility — so
-- the client's raw .delete() calls "succeeded" while affecting 0 rows
-- (un-likes never persisted, own posts/events never actually deleted,
-- content reappearing on refetch). These RPCs do the ownership check
-- themselves via SECURITY DEFINER, same fix as delete_story (0084).
begin;
select plan(7);

insert into auth.users (id) values
  ('99270000-0000-0000-0000-000000000001'), -- author / creator
  ('99270000-0000-0000-0000-000000000002'); -- someone else
insert into public.profiles (id, full_name, year_level, school, is_official)
values
  ('99270000-0000-0000-0000-000000000001', 'Author', 'Year 2', 'Test University', false),
  ('99270000-0000-0000-0000-000000000002', 'Someone Else', 'Year 2', 'Test University', false);

select set_config('request.jwt.claim.role', 'authenticated', true);
select set_config('request.jwt.claim.sub', '99270000-0000-0000-0000-000000000001', true);
set local role authenticated;

insert into public.posts (id, content) values ('99270000-0000-0000-0000-0000000000b1', 'my post');
insert into public.likes (post_id, user_id) values ('99270000-0000-0000-0000-0000000000b1', '99270000-0000-0000-0000-000000000001');
insert into public.events (id, title, location, start_time, school, creator_id)
values ('99270000-0000-0000-0000-0000000000d1', 'My Event', 'Campus', now() + interval '1 day', 'Test University', '99270000-0000-0000-0000-000000000001');

-- Ownership is enforced: someone else can neither delete the post nor
-- the event.
select set_config('request.jwt.claim.sub', '99270000-0000-0000-0000-000000000002', true);

select throws_ok(
  $$select public.delete_post('99270000-0000-0000-0000-0000000000b1')$$,
  null,
  'Post not found or you are not the author',
  'a non-author cannot delete someone else''s post'
);

select throws_ok(
  $$select public.delete_event('99270000-0000-0000-0000-0000000000d1')$$,
  null,
  'Event not found or you are not the creator',
  'a non-creator cannot delete someone else''s event'
);

-- Someone else un-liking the author's like is an idempotent no-op
-- that touches nothing.
select lives_ok(
  $$select public.unlike_post('99270000-0000-0000-0000-0000000000b1')$$,
  'unlike_post by a user who never liked is a harmless no-op'
);

reset role;
select is(
  (select count(*)::int from public.likes where post_id = '99270000-0000-0000-0000-0000000000b1'),
  1,
  '...and the author''s like row is untouched by it'
);

-- The owner's own calls actually persist — proving the RPCs bypass
-- the SELECT-visibility gap the raw .delete() calls fell into.
select set_config('request.jwt.claim.sub', '99270000-0000-0000-0000-000000000001', true);
set local role authenticated;

select lives_ok(
  $$select public.unlike_post('99270000-0000-0000-0000-0000000000b1')$$,
  'the author can un-like'
);

reset role;
select is(
  (select count(*)::int from public.likes where post_id = '99270000-0000-0000-0000-0000000000b1'),
  0,
  '...and the like is actually gone, not a silent no-op'
);

set local role authenticated;
select lives_ok(
  $$select public.delete_post('99270000-0000-0000-0000-0000000000b1');
     select public.delete_event('99270000-0000-0000-0000-0000000000d1')$$,
  'the author can delete their own post and event'
);
reset role;

select * from finish();
rollback;
