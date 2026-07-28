-- Coverage for 0084_delete_story_rpc.sql: delete_story() RPC. A raw
-- `supabase.from('stories').delete()` was empirically confirmed (in a
-- rolled-back local transaction) to silently affect 0 rows for the
-- story's own author — stories has no SELECT policy on the raw table,
-- and Postgres requires a row to satisfy SELECT visibility for an
-- UPDATE/DELETE to actually touch it, not just the DELETE policy's own
-- USING clause. Same bug class as community_members (0072) and posts
-- (0080), same fix (SECURITY DEFINER RPC).
begin;
select plan(4);

insert into auth.users (id) values
  ('99f00000-0000-0000-0000-000000000011'), -- story author
  ('99f00000-0000-0000-0000-000000000012'); -- someone else
insert into public.profiles (id, full_name, year_level, school, is_official)
values
  ('99f00000-0000-0000-0000-000000000011', 'Author', 'Year 2', 'Test University', false),
  ('99f00000-0000-0000-0000-000000000012', 'Someone Else', 'Year 2', 'Test University', false);

select set_config('request.jwt.claim.sub', '99f00000-0000-0000-0000-000000000011', true);
select set_config('request.jwt.claim.role', 'authenticated', true);
set local role authenticated;
insert into public.stories (id, author_id, media_type, image_url)
values ('99a10000-0000-0000-0000-000000000011', '99f00000-0000-0000-0000-000000000011', 'image', 'https://example.com/x.jpg');

-- Someone else cannot delete this story.
select set_config('request.jwt.claim.sub', '99f00000-0000-0000-0000-000000000012', true);

select throws_ok(
  $$select public.delete_story('99a10000-0000-0000-0000-000000000011')$$,
  null,
  'Story not found or you are not the author',
  'a non-author cannot delete someone else''s story'
);

reset role;

select is(
  (select count(*)::int from public.stories where id = '99a10000-0000-0000-0000-000000000011'),
  1,
  'the story survives a rejected delete attempt by a non-author'
);

-- The author can delete their own story, and it actually persists —
-- proving the RPC bypasses the SELECT-visibility gap a raw .delete()
-- call falls into.
select set_config('request.jwt.claim.sub', '99f00000-0000-0000-0000-000000000011', true);
set local role authenticated;

select lives_ok(
  $$select public.delete_story('99a10000-0000-0000-0000-000000000011')$$,
  'the author can delete their own story'
);

reset role;

select is(
  (select count(*)::int from public.stories where id = '99a10000-0000-0000-0000-000000000011'),
  0,
  'the story is actually gone, not a silent no-op'
);

select * from finish();
rollback;
