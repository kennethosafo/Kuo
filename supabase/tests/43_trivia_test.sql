-- Coverage for 0105_trivia.sql: game start (owner/admin only, one
-- unfinished game per channel, 10 server-picked questions), begin
-- (host only), answering (correct/incorrect scoring, duplicate and
-- late rejection, member-only), advancing to a finish, host cancel,
-- and the trivia_game_state view's guarantees (scores aggregation,
-- member-only visibility, correct_index never exposed).
begin;
select plan(30);

insert into auth.users (id) values
  ('aa430000-0000-0000-0000-000000000001'),
  ('aa430000-0000-0000-0000-000000000002'),
  ('aa430000-0000-0000-0000-000000000003'),
  ('aa430000-0000-0000-0000-000000000004');
insert into public.profiles (id, full_name, year_level, school, is_official) values
  ('aa430000-0000-0000-0000-000000000001', 'Owner', 'Year 2', 'Test University', false),
  ('aa430000-0000-0000-0000-000000000002', 'Member', 'Year 2', 'Test University', false),
  ('aa430000-0000-0000-0000-000000000003', 'Member Two', 'Year 2', 'Test University', false),
  ('aa430000-0000-0000-0000-000000000004', 'Outsider', 'Year 2', 'Test University', false);

select set_config('request.jwt.claim.sub', 'aa430000-0000-0000-0000-000000000001', true);
select set_config('request.jwt.claim.role', 'authenticated', true);
set local role authenticated;

insert into public.communities (id, name, description, created_by)
values ('aa430000-0000-0000-0000-000000000010', 'Trivia Kuo', 'Test', 'aa430000-0000-0000-0000-000000000001');

-- Stash the default channel id (auto-created with the community).
select set_config(
  'app.trivia_channel_id',
  (select id::text from public.kuo_channels
   where community_id = 'aa430000-0000-0000-0000-000000000010' and is_default
   limit 1),
  true
);

-- Two regular members join; the outsider never does.
select set_config('request.jwt.claim.sub', 'aa430000-0000-0000-0000-000000000002', true);
insert into public.community_members (community_id, user_id, role)
values ('aa430000-0000-0000-0000-000000000010', 'aa430000-0000-0000-0000-000000000002', 'member');
select set_config('request.jwt.claim.sub', 'aa430000-0000-0000-0000-000000000003', true);
insert into public.community_members (community_id, user_id, role)
values ('aa430000-0000-0000-0000-000000000010', 'aa430000-0000-0000-0000-000000000003', 'member');

-- A plain member cannot start a game.
select throws_ok(
  $$select public.start_trivia_game(current_setting('app.trivia_channel_id')::uuid)$$,
  null, null,
  'a regular member cannot start a trivia game'
);

-- The owner starts one; stash the returned game id.
select set_config('request.jwt.claim.sub', 'aa430000-0000-0000-0000-000000000001', true);
do $$
declare
  game uuid;
begin
  select public.start_trivia_game(current_setting('app.trivia_channel_id')::uuid) into game;
  perform set_config('app.trivia_game_id', game::text, true);
end $$;

select is(
  (select status from public.trivia_game_state where id = current_setting('app.trivia_game_id')::uuid),
  'lobby',
  'a started game begins in the lobby'
);

reset role;
select is(
  (select array_length(question_ids, 1)::int from public.trivia_games
   where id = current_setting('app.trivia_game_id')::uuid),
  10,
  'the game picks exactly 10 questions server-side'
);
set local role authenticated;
select set_config('request.jwt.claim.role', 'authenticated', true);
select set_config('request.jwt.claim.sub', 'aa430000-0000-0000-0000-000000000001', true);

select throws_ok(
  $$select public.start_trivia_game(current_setting('app.trivia_channel_id')::uuid)$$,
  null, null,
  'a second game on the same channel is rejected while one is unfinished'
);

-- Begin: host only.
select set_config('request.jwt.claim.sub', 'aa430000-0000-0000-0000-000000000002', true);
select throws_ok(
  $$select public.begin_trivia_question(current_setting('app.trivia_game_id')::uuid)$$,
  null, null,
  'a non-host cannot begin the game'
);

select set_config('request.jwt.claim.sub', 'aa430000-0000-0000-0000-000000000001', true);
select lives_ok(
  $$select public.begin_trivia_question(current_setting('app.trivia_game_id')::uuid)$$,
  'the host can begin the game'
);

select is(
  (select status from public.trivia_game_state where id = current_setting('app.trivia_game_id')::uuid),
  'active',
  'beginning flips the game to active'
);

select ok(
  (select question_started_at is not null from public.trivia_game_state
   where id = current_setting('app.trivia_game_id')::uuid),
  'beginning starts the question clock'
);

-- Look up the current question's correct index (and a wrong option)
-- as superuser — the member never gets to see this through any
-- client-readable path.
reset role;
select set_config('app.trivia_correct0', (
  select tq.correct_index::text
  from public.trivia_games g
  join public.trivia_questions tq on tq.id = g.question_ids[g.current_question_index + 1]
  where g.id = current_setting('app.trivia_game_id')::uuid
), true);
select set_config('app.trivia_wrong0', (((current_setting('app.trivia_correct0')::int + 1) % 4)::text), true);
set local role authenticated;
select set_config('request.jwt.claim.role', 'authenticated', true);

-- Member answers correctly.
select set_config('request.jwt.claim.sub', 'aa430000-0000-0000-0000-000000000002', true);
select lives_ok(
  $$select public.answer_trivia_question(
      current_setting('app.trivia_game_id')::uuid,
      current_setting('app.trivia_correct0')::smallint)$$,
  'a Kuo member can answer the current question'
);

reset role;
select is(
  (select is_correct from public.trivia_answers
   where game_id = current_setting('app.trivia_game_id')::uuid
     and user_id = 'aa430000-0000-0000-0000-000000000002'),
  true,
  'picking the correct index scores as correct'
);
set local role authenticated;
select set_config('request.jwt.claim.role', 'authenticated', true);
select set_config('request.jwt.claim.sub', 'aa430000-0000-0000-0000-000000000002', true);

select throws_ok(
  $$select public.answer_trivia_question(
      current_setting('app.trivia_game_id')::uuid,
      current_setting('app.trivia_correct0')::smallint)$$,
  null, null,
  'answering the same question twice is rejected'
);

-- Second member answers incorrectly.
select set_config('request.jwt.claim.sub', 'aa430000-0000-0000-0000-000000000003', true);
select lives_ok(
  $$select public.answer_trivia_question(
      current_setting('app.trivia_game_id')::uuid,
      current_setting('app.trivia_wrong0')::smallint)$$,
  'another member can answer with a different option'
);

reset role;
select is(
  (select is_correct from public.trivia_answers
   where game_id = current_setting('app.trivia_game_id')::uuid
     and user_id = 'aa430000-0000-0000-0000-000000000003'),
  false,
  'picking a wrong index scores as incorrect'
);

-- Rewind the clock past the 20-second window: even the host (a
-- member) is now too late.
update public.trivia_games
set question_started_at = now() - interval '30 seconds'
where id = current_setting('app.trivia_game_id')::uuid;
set local role authenticated;
select set_config('request.jwt.claim.role', 'authenticated', true);

select set_config('request.jwt.claim.sub', 'aa430000-0000-0000-0000-000000000001', true);
select throws_ok(
  $$select public.answer_trivia_question(
      current_setting('app.trivia_game_id')::uuid,
      current_setting('app.trivia_correct0')::smallint)$$,
  null, null,
  'an answer after the 20-second window is rejected'
);

select set_config('request.jwt.claim.sub', 'aa430000-0000-0000-0000-000000000004', true);
select throws_ok(
  $$select public.answer_trivia_question(
      current_setting('app.trivia_game_id')::uuid,
      current_setting('app.trivia_correct0')::smallint)$$,
  null, null,
  'a non-member cannot answer at all'
);

-- Advance: host only.
select set_config('request.jwt.claim.sub', 'aa430000-0000-0000-0000-000000000002', true);
select throws_ok(
  $$select public.advance_trivia_question(current_setting('app.trivia_game_id')::uuid)$$,
  null, null,
  'a non-host cannot advance the game'
);

select set_config('request.jwt.claim.sub', 'aa430000-0000-0000-0000-000000000001', true);
do $$
begin
  for i in 1..9 loop
    perform public.advance_trivia_question(current_setting('app.trivia_game_id')::uuid);
  end loop;
end $$;

select is(
  (select current_question_index::int from public.trivia_game_state
   where id = current_setting('app.trivia_game_id')::uuid),
  9,
  'advancing walks the game to the last question'
);

select is(
  (select status from public.trivia_game_state where id = current_setting('app.trivia_game_id')::uuid),
  'active',
  'the game is still active on the last question'
);

select lives_ok(
  $$select public.advance_trivia_question(current_setting('app.trivia_game_id')::uuid)$$,
  'the host can advance past the last question'
);

select is(
  (select status from public.trivia_game_state where id = current_setting('app.trivia_game_id')::uuid),
  'finished',
  'advancing past question 10 finishes the game'
);

-- The view never exposes the answer.
select ok(
  not exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'trivia_game_state'
      and column_name = 'correct_index'
  ),
  'the game-state view has no correct_index column'
);

-- Non-member visibility: the outsider sees nothing.
select set_config('request.jwt.claim.sub', 'aa430000-0000-0000-0000-000000000004', true);
select is(
  (select count(*)::int from public.trivia_game_state
   where id = current_setting('app.trivia_game_id')::uuid),
  0,
  'a non-member sees no game state'
);

-- Raw-table posture: a member CAN read the game row directly
-- (Realtime's per-subscriber SELECT-policy enforcement needs this for
-- the game room to receive question advances)...
select is(
  (select count(*)::int from public.trivia_games
   where id = current_setting('app.trivia_game_id')::uuid),
  0,
  'a non-member cannot read the game row directly'
);

select set_config('request.jwt.claim.sub', 'aa430000-0000-0000-0000-000000000002', true);
select ok(
  (select count(*) from public.trivia_games
   where id = current_setting('app.trivia_game_id')::uuid) = 1,
  'a member can read the game row directly (Realtime needs the SELECT policy)'
);

-- ...but answers stay read-invisible even to the member who wrote
-- them, so nobody can watch other players' choices land live.
select is(
  (select count(*)::int from public.trivia_answers
   where game_id = current_setting('app.trivia_game_id')::uuid),
  0,
  'answers are not directly readable, even by the answering member'
);

-- Scores aggregation, as a member: Member got 1 correct, Member Two
-- answered 1 total without a correct one.
select set_config('request.jwt.claim.sub', 'aa430000-0000-0000-0000-000000000002', true);
select is(
  (select (elem->>'correct')::int
   from public.trivia_game_state v, lateral jsonb_array_elements(v.scores) elem
   where v.id = current_setting('app.trivia_game_id')::uuid
     and elem->>'user_id' = 'aa430000-0000-0000-0000-000000000002'),
  1,
  'the view aggregates per-user correct counts'
);

select is(
  (select (elem->>'total')::int
   from public.trivia_game_state v, lateral jsonb_array_elements(v.scores) elem
   where v.id = current_setting('app.trivia_game_id')::uuid
     and elem->>'user_id' = 'aa430000-0000-0000-0000-000000000003'),
  1,
  'the view aggregates per-user answer totals'
);

-- Once the first game is finished a new one can start on the channel,
-- and the host can cancel it.
select set_config('request.jwt.claim.sub', 'aa430000-0000-0000-0000-000000000001', true);
do $$
declare
  game uuid;
begin
  select public.start_trivia_game(current_setting('app.trivia_channel_id')::uuid) into game;
  perform set_config('app.trivia_game2_id', game::text, true);
end $$;

select is(
  (select status from public.trivia_game_state where id = current_setting('app.trivia_game2_id')::uuid),
  'lobby',
  'a new game can start once the previous one finished'
);

select lives_ok(
  $$select public.cancel_trivia_game(current_setting('app.trivia_game2_id')::uuid)$$,
  'the host can cancel a game'
);

select is(
  (select status from public.trivia_game_state where id = current_setting('app.trivia_game2_id')::uuid),
  'finished',
  'cancelling marks the game finished'
);

reset role;
select * from finish();
rollback;
