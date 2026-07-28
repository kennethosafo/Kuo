-- Coverage for 0080_post_editing_and_author_nav.sql: update_post() RPC
-- (a raw posts_update_own RLS policy was tried first and empirically
-- confirmed to silently no-op — see that migration's header comment)
-- and feed_posts now exposing author_id (redacted for anonymous).
begin;
select plan(7);

insert into auth.users (id) values
  ('99f00000-0000-0000-0000-000000000001'), -- post author
  ('99f00000-0000-0000-0000-000000000002'); -- someone else
insert into public.profiles (id, full_name, year_level, school, is_official)
values
  ('99f00000-0000-0000-0000-000000000001', 'Author', 'Year 2', 'Test University', false),
  ('99f00000-0000-0000-0000-000000000002', 'Someone Else', 'Year 2', 'Test University', false);

select set_config('request.jwt.claim.sub', '99f00000-0000-0000-0000-000000000001', true);
select set_config('request.jwt.claim.role', 'authenticated', true);
set local role authenticated;
insert into public.posts (id, author_id, content, category, is_anonymous)
values ('99a10000-0000-0000-0000-000000000001', '99f00000-0000-0000-0000-000000000001', 'original text', 'general', false);

-- The author can edit their own post, and it actually persists.
select lives_ok(
  $$select public.update_post('99a10000-0000-0000-0000-000000000001', 'edited text', null, true, 'general', null, null, null, null)$$,
  'the author can edit their own post'
);

reset role;

select is(
  (select content from public.posts where id = '99a10000-0000-0000-0000-000000000001'),
  'edited text',
  'the edited content actually persisted, not a silent no-op'
);

select is(
  (select is_anonymous from public.posts where id = '99a10000-0000-0000-0000-000000000001'),
  true,
  'toggling anonymity via edit actually persisted'
);

select is(
  (select author_id from public.posts where id = '99a10000-0000-0000-0000-000000000001'),
  '99f00000-0000-0000-0000-000000000001',
  'author_id is untouched by the edit — never in update_post''s SET list'
);

-- Someone else cannot edit this post.
select set_config('request.jwt.claim.sub', '99f00000-0000-0000-0000-000000000002', true);
set local role authenticated;

select throws_ok(
  $$select public.update_post('99a10000-0000-0000-0000-000000000001', 'hijacked', null, false, 'general', null, null, null, null)$$,
  null,
  'Post not found or you are not the author',
  'a non-author cannot edit someone else''s post'
);

reset role;

-- feed_posts exposes author_id for a non-anonymous post, but redacts
-- it for an anonymous one, matching author_display_name/avatar_url.
select set_config('request.jwt.claim.sub', '99f00000-0000-0000-0000-000000000001', true);
set local role authenticated;

-- Flip back to non-anonymous first to check the exposed case.
select public.update_post('99a10000-0000-0000-0000-000000000001', 'edited text', null, false, 'general', null, null, null, null);

select is(
  (select author_id from public.feed_posts where id = '99a10000-0000-0000-0000-000000000001'),
  '99f00000-0000-0000-0000-000000000001',
  'feed_posts exposes author_id for a non-anonymous post'
);

select public.update_post('99a10000-0000-0000-0000-000000000001', 'edited text', null, true, 'general', null, null, null, null);

select is(
  (select author_id from public.feed_posts where id = '99a10000-0000-0000-0000-000000000001'),
  null,
  'feed_posts redacts author_id to null for an anonymous post'
);

reset role;

select * from finish();
rollback;
