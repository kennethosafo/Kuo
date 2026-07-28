-- Anonymous-post identity redaction: feed_posts is the only intended
-- read path for posts (the base table has zero SELECT policies), and
-- it must null out every author-identifying field — including to the
-- author's own later queries, not just other readers — whenever
-- is_anonymous is true. This is the exact class of leak
-- reports_review turned out to have (02_reports_review_lockdown_test)
-- for a different, unredacted read path onto the same data.
begin;
select plan(6);

insert into auth.users (id) values
  ('77777777-7777-7777-7777-777777777777'),
  ('88888888-8888-8888-8888-888888888888');
insert into public.profiles (id, full_name, year_level, school, avatar_url, is_official)
values
  ('77777777-7777-7777-7777-777777777777', 'Secret Author', 'Year 3', 'Test University', 'https://example.com/a.png', false),
  ('88888888-8888-8888-8888-888888888888', 'Other Reader', 'Year 1', 'Test University', null, false);

-- set_post_author_snapshot() stamps author_id from auth.uid() itself
-- (never trusts a client-supplied value), so the insert has to run as
-- the actual author.
select set_config('request.jwt.claim.sub', '77777777-7777-7777-7777-777777777777', true);
select set_config('request.jwt.claim.role', 'authenticated', true);
set local role authenticated;

insert into public.posts (id, content, is_anonymous, category)
values ('99999999-9999-9999-9999-999999999999', 'an anonymous confession', true, 'general');

-- Direct base-table access must return nothing at all, for anyone —
-- feed_posts is the only sanctioned read path.
select is(
  (select count(*) from public.posts)::int,
  0,
  'the base posts table returns zero rows to an authenticated reader, including the post''s own author'
);

select is(
  (select author_display_name from public.feed_posts where id = '99999999-9999-9999-9999-999999999999'),
  null,
  'the author''s own later read of their anonymous post still shows no display name'
);

select is(
  (select author_avatar_url from public.feed_posts where id = '99999999-9999-9999-9999-999999999999'),
  null,
  'the author''s own later read of their anonymous post still shows no avatar'
);

-- Switch to a completely different reader.
reset role;
select set_config('request.jwt.claim.sub', '88888888-8888-8888-8888-888888888888', true);
set local role authenticated;

select is(
  (select author_display_name from public.feed_posts where id = '99999999-9999-9999-9999-999999999999'),
  null,
  'a different reader sees no author display name on the anonymous post'
);

select is(
  (select school from public.feed_posts where id = '99999999-9999-9999-9999-999999999999'),
  null,
  'a different reader sees no school on the anonymous post'
);

select is(
  (select author_is_official from public.feed_posts where id = '99999999-9999-9999-9999-999999999999'),
  false,
  'author_is_official is redacted to false on the anonymous post even if the real author were official'
);

select * from finish();
rollback;
