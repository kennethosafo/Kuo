-- Coverage for 0106_tic_tac_toe.sql: game creation (1:1 only,
-- participant-only, one active game per conversation), every move
-- rule (turn order, taken cell, game-over), win + draw detection,
-- and participant-only reads on the games table.
begin;
select plan(20);

insert into auth.users (id) values
  ('9d100000-0000-0000-0000-000000000001'), -- X player
  ('9d100000-0000-0000-0000-000000000002'), -- O player
  ('9d100000-0000-0000-0000-000000000003'); -- outsider
insert into public.profiles (id, full_name, year_level, school, is_official)
values
  ('9d100000-0000-0000-0000-000000000001', 'Player One', 'Year 1', 'Test University', false),
  ('9d100000-0000-0000-0000-000000000002', 'Player Two', 'Year 1', 'Test University', false),
  ('9d100000-0000-0000-0000-000000000003', 'Outsider', 'Year 1', 'Test University', false);

-- Fixtures: a 1:1 DM and a 3-person group (0102's RPC) for the
-- group-rejection case.
insert into public.conversations (id) values
  ('9d100000-0000-0000-0000-0000000000c1'),
  ('9d100000-0000-0000-0000-0000000000c2');
insert into public.conversation_participants (conversation_id, user_id) values
  ('9d100000-0000-0000-0000-0000000000c1', '9d100000-0000-0000-0000-000000000001'),
  ('9d100000-0000-0000-0000-0000000000c1', '9d100000-0000-0000-0000-000000000002'),
  ('9d100000-0000-0000-0000-0000000000c2', '9d100000-0000-0000-0000-000000000001'),
  ('9d100000-0000-0000-0000-0000000000c2', '9d100000-0000-0000-0000-000000000002'),
  ('9d100000-0000-0000-0000-0000000000c2', '9d100000-0000-0000-0000-000000000003');
update public.conversations set is_group = true where id = '9d100000-0000-0000-0000-0000000000c2';

select set_config('request.jwt.claim.role', 'authenticated', true);
select set_config('request.jwt.claim.sub', '9d100000-0000-0000-0000-000000000001', true);
set local role authenticated;

-- 1. X starts; the challenge message carries the game.
select lives_ok(
  $$select public.start_tic_tac_toe('9d100000-0000-0000-0000-0000000000c1')$$,
  'a participant can start a game'
);

-- 2. (superuser read: messages/game rows visible to postgres)
reset role;
select is(
  (select count(*)::int from public.messages m
   join public.games g on g.id = m.game_id
   where m.conversation_id = '9d100000-0000-0000-0000-0000000000c1'),
  1,
  'the challenge message carries the game reference'
);
set local role authenticated;

-- 3. Outsider cannot start.
select set_config('request.jwt.claim.sub', '9d100000-0000-0000-0000-000000000003', true);
select throws_ok(
  $$select public.start_tic_tac_toe('9d100000-0000-0000-0000-0000000000c1')$$,
  null,
  'You are not in this conversation',
  'a non-participant cannot start a game'
);

-- 4. Groups are rejected in v1.
select set_config('request.jwt.claim.sub', '9d100000-0000-0000-0000-000000000001', true);
select throws_ok(
  $$select public.start_tic_tac_toe('9d100000-0000-0000-0000-0000000000c2')$$,
  null,
  'Games are 1:1 only for now',
  'group conversations cannot start games'
);

-- 5-9. Move rules: X moves, X again rejected, O on taken cell
-- rejected, O moves, second game while active rejected.
select lives_ok(
  $$select public.make_tic_tac_toe_move(
      (select id from public.games where conversation_id = '9d100000-0000-0000-0000-0000000000c1' limit 1), 0::smallint)$$,
  'X opens'
);
select throws_ok(
  $$select public.make_tic_tac_toe_move(
      (select id from public.games where conversation_id = '9d100000-0000-0000-0000-0000000000c1' limit 1), 1::smallint)$$,
  null,
  'Not your turn',
  'X cannot move twice in a row'
);
select set_config('request.jwt.claim.sub', '9d100000-0000-0000-0000-000000000002', true);
select throws_ok(
  $$select public.make_tic_tac_toe_move(
      (select id from public.games where conversation_id = '9d100000-0000-0000-0000-0000000000c1' limit 1), 0::smallint)$$,
  null,
  'That cell is taken',
  'O cannot take X''s cell'
);
select lives_ok(
  $$select public.make_tic_tac_toe_move(
      (select id from public.games where conversation_id = '9d100000-0000-0000-0000-0000000000c1' limit 1), 3::smallint)$$,
  'O answers'
);
select throws_ok(
  $$select public.start_tic_tac_toe('9d100000-0000-0000-0000-0000000000c1')$$,
  null,
  'Finish the current game first',
  'one active game per conversation'
);

-- 10-14. Play to X''s win (top row): X1, O4, X2.
select set_config('request.jwt.claim.sub', '9d100000-0000-0000-0000-000000000001', true);
select lives_ok(
  $$select public.make_tic_tac_toe_move(
      (select id from public.games where conversation_id = '9d100000-0000-0000-0000-0000000000c1' and state->>'status' = 'active' limit 1), 1::smallint)$$,
  'X plays 1'
);
select set_config('request.jwt.claim.sub', '9d100000-0000-0000-0000-000000000002', true);
select lives_ok(
  $$select public.make_tic_tac_toe_move(
      (select id from public.games where conversation_id = '9d100000-0000-0000-0000-0000000000c1' and state->>'status' = 'active' limit 1), 4::smallint)$$,
  'O plays 4'
);
select set_config('request.jwt.claim.sub', '9d100000-0000-0000-0000-000000000001', true);
select lives_ok(
  $$select public.make_tic_tac_toe_move(
      (select id from public.games where conversation_id = '9d100000-0000-0000-0000-0000000000c1' and state->>'status' = 'active' limit 1), 2::smallint)$$,
  'X completes the top row'
);

reset role;
select is(
  (select state->>'status' from public.games where conversation_id = '9d100000-0000-0000-0000-0000000000c1' limit 1),
  'won',
  'the win is detected'
);
select is(
  (select state->>'winner' from public.games where conversation_id = '9d100000-0000-0000-0000-0000000000c1' limit 1),
  'X',
  'X is recorded as the winner'
);
set local role authenticated;

-- 15. No moves after the end.
select throws_ok(
  $$select public.make_tic_tac_toe_move(
      (select id from public.games where conversation_id = '9d100000-0000-0000-0000-0000000000c1' limit 1), 5::smallint)$$,
  null,
  'This game is over',
  'moves after game over are rejected'
);

-- 16-18. A finished game frees the slot; play a full draw.
-- X0 O1 X2 O4 X3 O5 X7 O6 X8 fills the board with no line.
select lives_ok(
  $$select public.start_tic_tac_toe('9d100000-0000-0000-0000-0000000000c1')$$,
  'a new game can start once the previous one finished'
);
select lives_ok($$
  select public.make_tic_tac_toe_move(g.id, 0::smallint) from public.games g
    where g.conversation_id = '9d100000-0000-0000-0000-0000000000c1' and g.state->>'status' = 'active';
  select set_config('request.jwt.claim.sub', '9d100000-0000-0000-0000-000000000002', true);
  select public.make_tic_tac_toe_move(g.id, 1::smallint) from public.games g
    where g.conversation_id = '9d100000-0000-0000-0000-0000000000c1' and g.state->>'status' = 'active';
  select set_config('request.jwt.claim.sub', '9d100000-0000-0000-0000-000000000001', true);
  select public.make_tic_tac_toe_move(g.id, 2::smallint) from public.games g
    where g.conversation_id = '9d100000-0000-0000-0000-0000000000c1' and g.state->>'status' = 'active';
  select set_config('request.jwt.claim.sub', '9d100000-0000-0000-0000-000000000002', true);
  select public.make_tic_tac_toe_move(g.id, 4::smallint) from public.games g
    where g.conversation_id = '9d100000-0000-0000-0000-0000000000c1' and g.state->>'status' = 'active';
  select set_config('request.jwt.claim.sub', '9d100000-0000-0000-0000-000000000001', true);
  select public.make_tic_tac_toe_move(g.id, 3::smallint) from public.games g
    where g.conversation_id = '9d100000-0000-0000-0000-0000000000c1' and g.state->>'status' = 'active';
  select set_config('request.jwt.claim.sub', '9d100000-0000-0000-0000-000000000002', true);
  select public.make_tic_tac_toe_move(g.id, 5::smallint) from public.games g
    where g.conversation_id = '9d100000-0000-0000-0000-0000000000c1' and g.state->>'status' = 'active';
  select set_config('request.jwt.claim.sub', '9d100000-0000-0000-0000-000000000001', true);
  select public.make_tic_tac_toe_move(g.id, 7::smallint) from public.games g
    where g.conversation_id = '9d100000-0000-0000-0000-0000000000c1' and g.state->>'status' = 'active';
  select set_config('request.jwt.claim.sub', '9d100000-0000-0000-0000-000000000002', true);
  select public.make_tic_tac_toe_move(g.id, 6::smallint) from public.games g
    where g.conversation_id = '9d100000-0000-0000-0000-0000000000c1' and g.state->>'status' = 'active';
  select set_config('request.jwt.claim.sub', '9d100000-0000-0000-0000-000000000001', true);
  select public.make_tic_tac_toe_move(g.id, 8::smallint) from public.games g
    where g.conversation_id = '9d100000-0000-0000-0000-0000000000c1' and g.state->>'status' = 'active'
$$, 'a full draw plays out');

reset role;
select is(
  (select count(*)::int from public.games
   where conversation_id = '9d100000-0000-0000-0000-0000000000c1'
     and state->>'status' = 'draw'),
  1,
  'the draw is detected (now() is transaction-stable, so "latest game" is matched by status, not created_at)'
);

-- 19-20. Participant-only reads.
set local role authenticated;
select set_config('request.jwt.claim.sub', '9d100000-0000-0000-0000-000000000003', true);
select is(
  (select count(*)::int from public.games where conversation_id = '9d100000-0000-0000-0000-0000000000c1'),
  0,
  'an outsider cannot read the games table'
);
select set_config('request.jwt.claim.sub', '9d100000-0000-0000-0000-000000000002', true);
select is(
  (select count(*)::int from public.games where conversation_id = '9d100000-0000-0000-0000-0000000000c1'),
  2,
  'a participant sees both games'
);
reset role;

select * from finish();
rollback;
