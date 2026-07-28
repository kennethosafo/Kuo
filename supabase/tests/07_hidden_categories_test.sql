-- hidden_categories: a reader-side preference, not author-side —
-- verify it filters feed_posts for the reader who set it, doesn't
-- affect other readers, and doesn't hide the post from its own author.
begin;
select plan(4);

insert into auth.users (id) values
  ('11100000-0000-0000-0000-000000000001'),
  ('11100000-0000-0000-0000-000000000002');
insert into public.profiles (id, full_name, year_level, school, is_official, hidden_categories)
values
  ('11100000-0000-0000-0000-000000000001', 'Poster', 'Year 2', 'Test University', false, '{}'),
  ('11100000-0000-0000-0000-000000000002', 'Reader', 'Year 1', 'Test University', false, array['confession']);

select set_config('request.jwt.claim.sub', '11100000-0000-0000-0000-000000000001', true);
select set_config('request.jwt.claim.role', 'authenticated', true);
set local role authenticated;
insert into public.posts (id, content, is_anonymous, category)
values ('22200000-0000-0000-0000-000000000001', 'a confession post', true, 'confession');

reset role;
select set_config('request.jwt.claim.sub', '11100000-0000-0000-0000-000000000002', true);
set local role authenticated;

select is(
  (select count(*)::int from public.feed_posts where id = '22200000-0000-0000-0000-000000000001'),
  0,
  'a reader who hid the confession category does not see a confession post'
);

update public.profiles set hidden_categories = '{}' where id = '11100000-0000-0000-0000-000000000002';

select is(
  (select count(*)::int from public.feed_posts where id = '22200000-0000-0000-0000-000000000001'),
  1,
  'clearing hidden_categories makes the post visible again to the same reader'
);

reset role;

-- The post's own author must still see it regardless of their own
-- hidden_categories setting.
update public.profiles set hidden_categories = array['confession'] where id = '11100000-0000-0000-0000-000000000001';

select set_config('request.jwt.claim.sub', '11100000-0000-0000-0000-000000000001', true);
set local role authenticated;

select is(
  (select count(*)::int from public.feed_posts where id = '22200000-0000-0000-0000-000000000001'),
  1,
  'hidden_categories never hides a post from its own author, even if they hid that category for themselves'
);

reset role;

-- A third reader with no hidden_categories set at all must be unaffected.
insert into auth.users (id) values ('11100000-0000-0000-0000-000000000003');
insert into public.profiles (id, full_name, year_level, school, is_official)
values ('11100000-0000-0000-0000-000000000003', 'Other Reader', 'Year 3', 'Test University', false);

select set_config('request.jwt.claim.sub', '11100000-0000-0000-0000-000000000003', true);
set local role authenticated;

select is(
  (select count(*)::int from public.feed_posts where id = '22200000-0000-0000-0000-000000000001'),
  1,
  'a reader with no hidden_categories set sees the post normally'
);

select * from finish();
rollback;
