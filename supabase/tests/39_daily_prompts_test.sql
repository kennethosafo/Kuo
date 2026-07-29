-- Daily prompts (0101): post_daily_prompt() authors an ordinary
-- 'general' feed post as the official account (via the
-- request.jwt.claim.sub switch that set_post_author_snapshot reads),
-- rotates least-recently-used-first through the seeded pool, and
-- stamps last_used_at on the prompt it used.
--
-- Post assertions key off the RETURNED post id, never "latest by
-- created_at": now() is transaction time, so both posts share one
-- created_at and any recency ordering between them is ambiguous.
begin;
select plan(8);

-- The official account, fixtured the same way the 0058-era tests do:
-- an ordinary profile row with is_official = true, inserted as
-- postgres (the is_official guard trigger only constrains what an
-- authenticated user can do to their own row).
insert into auth.users (id) values
  ('aa390000-0000-0000-0000-000000000001');
insert into public.profiles (id, full_name, year_level, school, is_official) values
  ('aa390000-0000-0000-0000-000000000001', 'Kuo', 'Official', 'Kuo Team', true);

-- The prompt the first call MUST pick: every seeded row has
-- last_used_at null, and the picker orders nulls first then id, so
-- the expected content is simply the same ordering evaluated here.
select content as expected_first from public.daily_prompts
order by last_used_at asc nulls first, id limit 1 \gset

-- ---------- first call ----------

select coalesce(public.post_daily_prompt()::text, '') as first_post_id \gset

select isnt(:'first_post_id'::text, ''::text, 'post_daily_prompt() returns the new post id');

select is(
  (select author_id from public.posts where id = :'first_post_id'::uuid),
  'aa390000-0000-0000-0000-000000000001'::uuid,
  'the post is authored by the official account (claim switch reached set_post_author_snapshot)'
);

select is(
  (select content from public.posts where id = :'first_post_id'::uuid),
  :'expected_first',
  'the post content is the least-recently-used prompt'
);

select is(
  (select (category, is_anonymous, is_spotlight, community_id)::text from public.posts
   where id = :'first_post_id'::uuid),
  '(general,f,f,)'::text,
  'the post is category general, not anonymous, not spotlight, no community'
);

select is(
  (select count(*)::int from public.daily_prompts
   where content = :'expected_first' and last_used_at is not null),
  1,
  'the chosen prompt''s last_used_at was stamped'
);

-- ---------- rotation: second call picks a DIFFERENT prompt ----------

-- Capture the expected pick BEFORE calling — after the call the chosen
-- row's last_used_at is already stamped, so the same ordering would
-- point one prompt too far ahead.
select content as expected_second from public.daily_prompts
order by last_used_at asc nulls first, id limit 1 \gset

select coalesce(public.post_daily_prompt()::text, '') as second_post_id \gset

select isnt(:'second_post_id'::text, ''::text, 'a second call also creates a post');

select is(
  (select content from public.posts where id = :'second_post_id'::uuid),
  :'expected_second',
  'the second call posts the next least-recently-used prompt'
);

select isnt(
  (select content from public.posts where id = :'second_post_id'::uuid),
  :'expected_first',
  'rotation works: the second prompt differs from the first'
);

select * from finish();
rollback;
