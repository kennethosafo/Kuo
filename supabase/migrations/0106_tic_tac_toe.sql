-- Tic-tac-toe in DMs — the first in-chat game, iMessage-style: the
-- board IS a message, turns are async (push handles "your move" via
-- the challenge message; per-move push is a documented follow-up).
--
-- Design points:
--   * The game lives in `games` (state as one jsonb blob — 9 cells,
--     two player ids, turn, status) and the chat message just
--     references it (messages.game_id, on delete set null, same
--     posture as shared_post_id 0081). The message is immutable chat
--     history; the card renders the LIVE game row, so every client
--     converges via realtime without message edits.
--   * ALL rules are server-side in RPCs (turn order, legal cell, win/
--     draw) — the client is a dumb renderer, so a hand-crafted API
--     call can't cheat. Same "untrusted client" posture as everything
--     else in this schema.
--   * 1:1 conversations only for v1 (group games need opponent-picking
--     UX; noted as follow-up). One active game per conversation —
--     starting a new one is rejected while another is active.
--   * Reads go through a participant-only SELECT policy on games
--     (NOT the no-select-policy pattern — other participants must be
--     able to watch the board live).
--
-- Run after 0104_admin_spotlight.sql. NOTE: 0105_trivia.sql is being
-- built concurrently by another workstream; both are independent.

-- ============================================================
-- 1. games
-- ============================================================
create table public.games (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  game_type text not null default 'tic_tac_toe' check (game_type in ('tic_tac_toe')),
  -- {board: ('X'|'O'|null)[9], x_player: uuid, o_player: uuid,
  --  turn: 'X'|'O', status: 'active'|'won'|'draw', winner: 'X'|'O'|null}
  state jsonb not null,
  created_by uuid not null references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index games_conversation_id_idx on public.games (conversation_id);

alter table public.games enable row level security;

-- Participants watch the board live; writes are RPC-only (no insert/
-- update/delete policies at all).
create policy "games_select_participant" on public.games
  for select using (
    exists (
      select 1 from public.conversation_participants cp
      where cp.conversation_id = games.conversation_id and cp.user_id = auth.uid()
    )
  );

alter publication supabase_realtime add table public.games;

-- ============================================================
-- 2. messages.game_id — the challenge message that renders the board
-- ============================================================
alter table public.messages
  add column game_id uuid references public.games (id) on delete set null;

alter table public.messages drop constraint messages_content_or_media_check;
alter table public.messages add constraint messages_content_or_media_check
  check (
    (content is not null and char_length(trim(content)) between 1 and 1000)
    or media_path is not null
    or audio_url is not null
    or shared_post_id is not null
    or shared_event_id is not null
    or shared_profile_id is not null
    or game_id is not null
  );

-- ============================================================
-- 3. start_tic_tac_toe() — create the game + its chat message
-- ============================================================
create or replace function public.start_tic_tac_toe(target_conversation_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  opponent_id uuid;
  new_game_id uuid;
begin
  if public.current_user_is_banned() then
    raise exception 'Banned accounts cannot start games';
  end if;

  -- Caller must be a participant, and it must be a 1:1 DM (v1).
  select cp.user_id into opponent_id
  from public.conversation_participants cp
  where cp.conversation_id = target_conversation_id and cp.user_id <> auth.uid();

  if opponent_id is null or not exists (
    select 1 from public.conversation_participants cp
    where cp.conversation_id = target_conversation_id and cp.user_id = auth.uid()
  ) then
    raise exception 'You are not in this conversation';
  end if;

  if (select count(*) from public.conversation_participants cp
      where cp.conversation_id = target_conversation_id) <> 2 then
    raise exception 'Games are 1:1 only for now';
  end if;

  if exists (
    select 1 from public.games g
    where g.conversation_id = target_conversation_id and g.state->>'status' = 'active'
  ) then
    raise exception 'Finish the current game first';
  end if;

  insert into public.games (conversation_id, state, created_by)
  values (
    target_conversation_id,
    jsonb_build_object(
      'board', jsonb_build_array(null,null,null,null,null,null,null,null,null),
      'x_player', auth.uid(),
      'o_player', opponent_id,
      'turn', 'X',
      'status', 'active',
      'winner', null
    ),
    auth.uid()
  )
  returning id into new_game_id;

  -- The challenge message — set_message_sender stamps auth.uid() as
  -- sender, same trick the pgTAP suite relies on.
  insert into public.messages (conversation_id, content, game_id)
  values (target_conversation_id, 'Tic-tac-toe — tap to play', new_game_id);

  return new_game_id;
end;
$$;

revoke execute on function public.start_tic_tac_toe(uuid) from public;
grant execute on function public.start_tic_tac_toe(uuid) to authenticated;

-- ============================================================
-- 4. make_tic_tac_toe_move() — every rule lives here
-- ============================================================
create or replace function public.make_tic_tac_toe_move(target_game_id uuid, cell_position smallint)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  g public.games;
  caller_mark text;
  board jsonb;
  lines int[][] := array[[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];
  line int[];
  a text; b text; c text;
  won boolean := false;
  new_status text;
begin
  if public.current_user_is_banned() then
    raise exception 'Banned accounts cannot play';
  end if;

  select * into g from public.games where id = target_game_id for update;
  if not found then
    raise exception 'Game not found';
  end if;

  -- Who is the caller in this game?
  if auth.uid() = (g.state->>'x_player')::uuid then
    caller_mark := 'X';
  elsif auth.uid() = (g.state->>'o_player')::uuid then
    caller_mark := 'O';
  else
    raise exception 'You are not a player in this game';
  end if;

  if g.state->>'status' <> 'active' then
    raise exception 'This game is over';
  end if;

  if g.state->>'turn' <> caller_mark then
    raise exception 'Not your turn';
  end if;

  if cell_position is null or cell_position < 0 or cell_position > 8 then
    raise exception 'Invalid position';
  end if;

  board := g.state->'board';
  if board->>cell_position is not null then
    raise exception 'That cell is taken';
  end if;

  board := jsonb_set(board, array[cell_position::text], to_jsonb(caller_mark));

  -- Win check across the 8 lines.
  foreach line slice 1 in array lines loop
    a := board->>(line[1]); b := board->>(line[2]); c := board->>(line[3]);
    if a is not null and a = b and b = c then
      won := true;
      exit;
    end if;
  end loop;

  if won then
    new_status := 'won';
  elsif (select count(*) from jsonb_array_elements_text(board) as t(cell) where t.cell is not null) = 9 then
    new_status := 'draw';
  else
    new_status := 'active';
  end if;

  update public.games
  set state = jsonb_build_object(
        'board', board,
        'x_player', g.state->'x_player',
        'o_player', g.state->'o_player',
        'turn', case when new_status = 'active' then (case when caller_mark = 'X' then 'O' else 'X' end) else g.state->>'turn' end,
        'status', new_status,
        'winner', case when won then caller_mark else null end
      ),
      updated_at = now()
  where id = target_game_id;
end;
$$;

revoke execute on function public.make_tic_tac_toe_move(uuid, smallint) from public;
grant execute on function public.make_tic_tac_toe_move(uuid, smallint) to authenticated;
