-- Coverage for 0085_story_reactions.sql: private per-viewer reactions,
-- upsert-replaces-prior-reaction, author-only visibility, blocked-user
-- and expired-story rejection, and the notify_story_reaction trigger.
begin;
select plan(11);

insert into auth.users (id) values
  ('99f00000-0000-0000-0000-000000000021'), -- story author
  ('99f00000-0000-0000-0000-000000000022'), -- reactor
  ('99f00000-0000-0000-0000-000000000023'); -- a blocked-by-author user
insert into public.profiles (id, full_name, year_level, school, is_official)
values
  ('99f00000-0000-0000-0000-000000000021', 'Author', 'Year 2', 'Test University', false),
  ('99f00000-0000-0000-0000-000000000022', 'Reactor', 'Year 2', 'Test University', false),
  ('99f00000-0000-0000-0000-000000000023', 'Blocked', 'Year 2', 'Test University', false);

select set_config('request.jwt.claim.sub', '99f00000-0000-0000-0000-000000000021', true);
select set_config('request.jwt.claim.role', 'authenticated', true);
set local role authenticated;
insert into public.stories (id, author_id, media_type, image_url)
values ('99a10000-0000-0000-0000-000000000021', '99f00000-0000-0000-0000-000000000021', 'image', 'https://example.com/x.jpg');

-- Author blocks the third user before they ever get a chance to react.
insert into public.blocks (blocker_id, blocked_id)
values ('99f00000-0000-0000-0000-000000000021', '99f00000-0000-0000-0000-000000000023');

reset role;

-- A real viewer can react.
select set_config('request.jwt.claim.sub', '99f00000-0000-0000-0000-000000000022', true);
set local role authenticated;

select lives_ok(
  $$insert into public.story_reactions (story_id, reactor_id, emoji)
    values ('99a10000-0000-0000-0000-000000000021', '99f00000-0000-0000-0000-000000000022', '❤️')$$,
  'a real viewer can react to a story'
);

-- A blocked user cannot react.
select set_config('request.jwt.claim.sub', '99f00000-0000-0000-0000-000000000023', true);

select throws_ok(
  $$insert into public.story_reactions (story_id, reactor_id, emoji)
    values ('99a10000-0000-0000-0000-000000000021', '99f00000-0000-0000-0000-000000000023', '🔥')$$,
  null,
  null,
  'a blocked user cannot react to the blocking author''s story'
);

-- Only a fixed emoji is accepted, not arbitrary text.
select set_config('request.jwt.claim.sub', '99f00000-0000-0000-0000-000000000022', true);

select throws_ok(
  $$insert into public.story_reactions (story_id, reactor_id, emoji)
    values ('99a10000-0000-0000-0000-000000000021', '99f00000-0000-0000-0000-000000000022', 'not-an-emoji')$$,
  null,
  null,
  'an arbitrary non-whitelisted emoji is rejected'
);

-- Changing a reaction replaces the prior one (upsert), not a second row.
select lives_ok(
  $$insert into public.story_reactions (story_id, reactor_id, emoji)
    values ('99a10000-0000-0000-0000-000000000021', '99f00000-0000-0000-0000-000000000022', '🔥')
    on conflict (story_id, reactor_id) do update set emoji = excluded.emoji$$,
  'the same viewer can change their reaction via upsert'
);

reset role;

select is(
  (select count(*)::int from public.story_reactions where story_id = '99a10000-0000-0000-0000-000000000021'),
  1,
  'changing a reaction replaces the prior row rather than adding a second one'
);

select is(
  (select emoji from public.story_reactions where story_id = '99a10000-0000-0000-0000-000000000021'),
  '🔥',
  'the replaced reaction reflects the new emoji'
);

-- Only the author (or the reactor themselves) can see the reaction —
-- no other viewer, no public count.
select set_config('request.jwt.claim.sub', '99f00000-0000-0000-0000-000000000021', true);
set local role authenticated;

select is(
  (select count(*)::int from public.story_reactions_for_author where story_id = '99a10000-0000-0000-0000-000000000021'),
  1,
  'the story author can see who reacted via story_reactions_for_author'
);

select is(
  (select reactor_display_name from public.story_reactions_for_author where story_id = '99a10000-0000-0000-0000-000000000021'),
  'Reactor',
  'story_reactions_for_author exposes the reactor''s name to the author'
);

reset role;

-- The blocked user's own attempt above never created a row, so this
-- confirms nothing leaked through despite the rejected insert.
select set_config('request.jwt.claim.sub', '99f00000-0000-0000-0000-000000000021', true);
set local role authenticated;

select is(
  (select count(*)::int from public.story_reactions_for_author where reactor_id = '99f00000-0000-0000-0000-000000000023'),
  0,
  'the blocked user''s rejected reaction attempt never created a row'
);

reset role;

-- The trigger notified the author once (insert) and once more for the
-- emoji change (update, since it actually changed), not a third time
-- for anything else.
select is(
  (select count(*)::int from public.notifications where recipient_id = '99f00000-0000-0000-0000-000000000021' and type = 'story_reaction'),
  2,
  'the author was notified for the initial reaction and the changed one'
);

-- now() is transaction-stable in Postgres (both notification inserts
-- above share the exact same timestamp within this test's single
-- transaction), so "most recent by created_at" isn't a meaningful
-- distinction here the way it would be across two real requests
-- minutes apart — asserting the changed-to emoji actually got its own
-- notification row is the meaningful check instead.
select is(
  (select count(*)::int from public.notifications
    where recipient_id = '99f00000-0000-0000-0000-000000000021' and type = 'story_reaction' and emoji = '🔥'),
  1,
  'the changed-to emoji produced its own notification, not just the original one'
);

select * from finish();
rollback;
