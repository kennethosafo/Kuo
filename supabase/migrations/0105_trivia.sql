-- Kuo: live trivia in channels (Kahoot-lite) — an owner/admin starts a
-- 10-question game on a text channel, members race to answer each
-- question inside a 20-second window, scores accumulate across the
-- game, podium at the end.
--
-- Trust shape, same posture as 0102_group_dms.sql:
--   - trivia_games / trivia_answers have RLS enabled with NO client
--     write path at all — every mutation goes through SECURITY DEFINER
--     RPCs. trivia_games carries ONE read-only member SELECT policy,
--     which Realtime needs to deliver postgres_changes to subscribers
--     (it enforces SELECT policies per-subscriber, same as
--     kuo_messages in 0023); trivia_answers has no policies at all, so
--     its publication is inert on purpose — a readable answers table
--     would leak every player's selected_index/is_correct live and let
--     anyone copy the right answer.
--   - Reads the client actually needs go through the
--     trivia_game_state view, which is what lets us expose the current
--     question's text/options WITHOUT ever exposing correct_index (if
--     the client could read correct_index, anyone could watch the row
--     and auto-win — the game is speed, so the answer must be
--     server-side only until scoring).
--   - trivia_questions is deliberately SELECT-able by any authenticated
--     user (questions aren't secret — the fun is speed, not secrecy),
--     with no client write path: the bank is seeded here and curated
--     server-side only.
--
-- Run after 0104_admin_spotlight.sql.

-- ============================================================
-- 1. trivia_questions — the shared question bank. Options are a
-- jsonb array of exactly 4 strings; correct_index points into it.
-- CHECK constraints can't contain subqueries, so the "array of 4
-- strings" validation lives in an IMMUTABLE function instead.
-- ============================================================
create or replace function public.is_valid_trivia_options(options jsonb)
returns boolean
language sql
immutable
set search_path = public
as $$
  select jsonb_typeof(options) = 'array'
    and jsonb_array_length(options) = 4
    and (select bool_and(jsonb_typeof(value) = 'string') from jsonb_array_elements(options));
$$;

create table public.trivia_questions (
  id uuid primary key default gen_random_uuid(),
  question text not null check (char_length(trim(question)) between 1 and 200),
  options jsonb not null check (public.is_valid_trivia_options(options)),
  correct_index smallint not null check (correct_index between 0 and 3),
  active boolean not null default true
);

alter table public.trivia_questions enable row level security;

-- Questions aren't secret — the fun is speed, not secrecy. Any signed-in
-- user may read the bank; there is deliberately no client write path
-- (no insert/update/delete policies — curation is server-side only).
create policy "trivia_questions_select_authenticated" on public.trivia_questions
  for select using (auth.role() = 'authenticated');

grant select on public.trivia_questions to authenticated;

-- ============================================================
-- 2. Seed: 40 questions — Ghanaian campus life, Ghana general
-- knowledge, pop culture, fun science.
-- ============================================================
insert into public.trivia_questions (question, options, correct_index) values
  ('What does ''SRC'' stand for on a Ghanaian university campus?', '["Students'' Representative Council", "Senior Residents'' Committee", "Student Registration Centre", "Sports and Recreation Club"]', 0),
  ('Which university is located in Legon, Accra?', '["KNUST", "University of Ghana", "University of Cape Coast", "Ashesi University"]', 1),
  ('KNUST is located in which city?', '["Accra", "Kumasi", "Tamale", "Ho"]', 1),
  ('What is waakye?', '["A spicy soup", "Rice and beans, usually with gari, spaghetti and egg", "A fried yam dish", "A type of kenkey"]', 1),
  ('What is ''hall week'' on a Ghanaian campus?', '["Exam revision week", "Orientation for freshers", "A hall of residence''s week of events and celebrations", "A week with no lectures"]', 2),
  ('Which of these is a hall at the University of Ghana, Legon?', '["Unity Hall", "Katanga Hall", "Mensah Sarbah Hall", "Republic Hall"]', 2),
  ('What does ''fresher'' mean on campus?', '["A final-year student", "A first-year student", "A teaching assistant", "A hall porter"]', 1),
  ('In Ghanaian university grading, what does CWA stand for?', '["Class Work Assessment", "Course Work Average", "Cumulative Weighted Average", "Certified Weighted Aggregate"]', 2),
  ('What is ''chofi''?', '["Grilled tilapia", "Fried plantain", "Roasted corn", "Fried turkey tail"]', 3),
  ('What does UCC stand for?', '["University of Cape Coast", "United College of Commerce", "University of Central Cape", "Upper Coast College"]', 0),
  ('What is the capital of Ghana?', '["Kumasi", "Accra", "Tamale", "Sekondi-Takoradi"]', 1),
  ('In which year did Ghana gain independence?', '["1945", "1957", "1960", "1966"]', 1),
  ('Who was the first President of Ghana?', '["J.B. Danquah", "J.J. Rawlings", "Kwame Nkrumah", "John Agyekum Kufuor"]', 2),
  ('What is Ghana''s currency?', '["Naira", "Dalasi", "CFA franc", "Cedi"]', 3),
  ('How many regions does Ghana have?', '["10", "12", "14", "16"]', 3),
  ('The Black Stars are Ghana''s national team in which sport?', '["Basketball", "Rugby", "Football", "Boxing"]', 2),
  ('Lake Volta is famous as what?', '["One of the world''s largest man-made lakes", "The world''s deepest lake", "A salt lake", "A crater lake"]', 0),
  ('Kente cloth is traditionally woven by which ethnic group?', '["Asante", "Dagomba", "Fante", "Ga"]', 0),
  ('Cape Coast Castle is historically linked to what?', '["Gold minting", "The transatlantic slave trade", "The first university", "The cocoa trade"]', 1),
  ('How is fufu traditionally eaten?', '["With chopsticks", "With a fork", "With the right hand", "Cold, with milk"]', 2),
  ('Which Ghanaian city is known as the Garden City?', '["Accra", "Kumasi", "Takoradi", "Koforidua"]', 1),
  ('Mole National Park is famous for which animals?', '["Gorillas", "Elephants", "Tree-climbing lions", "Flamingos"]', 1),
  ('Ghana was formerly known as what?', '["Ivory Coast", "Grain Coast", "Slave Coast", "Gold Coast"]', 3),
  ('What is the title of Ghana''s national anthem?', '["God Bless Our Homeland Ghana", "Arise, Ghana", "Ghana Our Motherland", "Lift High the Flag of Ghana"]', 0),
  ('What is hiplife?', '["A Ghanaian blend of highlife and hip-hop", "A Nigerian street-pop style", "A South African house subgenre", "A Congolese dance style"]', 0),
  ('Which Ghanaian artist made ''Kwaku the Traveller''?', '["Yaw Tog", "Black Sherif", "KiDi", "Kuami Eugene"]', 1),
  ('Which series features the character Wednesday Addams?', '["Stranger Things", "Wednesday", "Euphoria", "The Umbrella Academy"]', 1),
  ('Who played Black Panther in the Marvel films?', '["Michael B. Jordan", "Daniel Kaluuya", "Chadwick Boseman", "John Boyega"]', 2),
  ('Which app is famous for short vertical videos?', '["LinkedIn", "Pinterest", "TikTok", "Reddit"]', 2),
  ('Which artist released the album ''Renaissance''?', '["Rihanna", "Beyoncé", "SZA", "Tems"]', 1),
  ('Which Afrobeats star sang ''Essence'' with Tems?', '["Burna Boy", "Davido", "Wizkid", "Rema"]', 2),
  ('Which footballer has won the most Ballon d''Or awards?', '["Cristiano Ronaldo", "Pelé", "Zinedine Zidane", "Lionel Messi"]', 3),
  ('The ''Jerusalema'' dance challenge came from which country?', '["Nigeria", "Ghana", "South Africa", "Kenya"]', 2),
  ('Roughly how long does light from the Sun take to reach Earth?', '["About 8 seconds", "About 8 minutes", "About 8 hours", "Instantly"]', 1),
  ('What is vitamin D mainly known for in the body?', '["Night vision", "Blood clotting", "Strong bones", "Hearing"]', 2),
  ('Which planet has the most known moons?', '["Mars", "Saturn", "Mercury", "Venus"]', 1),
  ('What is the chemical symbol for gold?', '["Ag", "Gd", "Go", "Au"]', 3),
  ('How many hearts does an octopus have?', '["1", "2", "3", "4"]', 2),
  ('Which blood group is known as the universal donor?', '["AB positive", "A negative", "O negative", "B positive"]', 2),
  ('Water is made of which two elements?', '["Carbon and oxygen", "Hydrogen and oxygen", "Hydrogen and nitrogen", "Oxygen and helium"]', 1);

-- ============================================================
-- 3. trivia_games — one row per game. question_ids is the 10-question
-- set picked server-side at start (same set, same order, for every
-- player — no per-client randomness to game). current_question_index
-- is 0-based into that array.
--
-- READ-ONLY member policy, no write policies: every mutation goes
-- through the SECURITY DEFINER RPCs below. The SELECT policy exists
-- for exactly one reason — Realtime enforces SELECT policies
-- per-subscriber (same as kuo_messages in 0023), so without it the
-- game room's postgres_changes subscription on this table receives
-- NOTHING and players never see the question advance. Row contents
-- are safe to expose: members already read every column through the
-- trivia_game_state view, and correct_index lives on
-- trivia_questions, never here.
-- ============================================================
create table public.trivia_games (
  id uuid primary key default gen_random_uuid(),
  community_id uuid not null references public.communities (id) on delete cascade,
  channel_id uuid not null references public.kuo_channels (id) on delete cascade,
  host_id uuid not null references public.profiles (id) on delete cascade,
  status text not null default 'lobby' check (status in ('lobby', 'active', 'finished')),
  current_question_index smallint not null default 0,
  question_ids uuid[] not null,
  question_started_at timestamptz,
  created_at timestamptz not null default now()
);

create index trivia_games_channel_id_idx on public.trivia_games (channel_id);

alter table public.trivia_games enable row level security;

-- Realtime authorizes each subscriber by replaying the WAL row against
-- their SELECT policies; with the default replica identity an UPDATE's
-- WAL record doesn't carry the full row, that check fails closed, and
-- the event is silently dropped (verified live against local realtime
-- — no UPDATE reached a member subscriber until this was set). The
-- game room lives on UPDATEs (begin/advance/finish), so FULL is
-- required, not optional.
alter table public.trivia_games replica identity full;

create policy "trivia_games_select_member" on public.trivia_games
  for select using (
    exists (
      select 1 from public.community_members cm
      where cm.community_id = trivia_games.community_id and cm.user_id = auth.uid()
    )
  );

-- ============================================================
-- 4. trivia_answers — one row per player per question (the unique
-- constraint is the hard stop behind the friendly RPC check).
-- RPC-only writes — and deliberately NO select policy either: the
-- game room subscribes to this table for answer activity, but a
-- member-readable policy would let any player watch everyone else's
-- selected_index/is_correct land live and just copy the right option.
-- Keeping the table read-invisible makes that subscription inert by
-- design; scores still reach clients on every question advance via
-- the trivia_games row update → trivia_game_state refetch path.
-- ============================================================
create table public.trivia_answers (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references public.trivia_games (id) on delete cascade,
  question_index smallint not null,
  user_id uuid not null references public.profiles (id) on delete cascade,
  selected_index smallint not null check (selected_index between 0 and 3),
  is_correct boolean not null,
  answered_at timestamptz not null default now(),
  unique (game_id, question_index, user_id)
);

create index trivia_answers_game_id_idx on public.trivia_answers (game_id);

alter table public.trivia_answers enable row level security;

-- ============================================================
-- 5. trivia_game_state — the client's ONLY read path into a game.
-- security_invoker=false (same "read only through the view" pattern as
-- kuo_messages_with_reply_count), so the membership check is
-- re-implemented explicitly in the WHERE clause. correct_index is
-- deliberately NEVER exposed: if it were, anyone could read the answer
-- from the client and win every round — scoring stays server-side in
-- answer_trivia_question(). The current question is only exposed while
-- the game is active (never in the lobby, where question_started_at
-- isn't live yet).
-- ============================================================
create view public.trivia_game_state
with (security_invoker = false)
as
select
  g.id,
  g.community_id,
  g.channel_id,
  g.host_id,
  host.full_name as host_display_name,
  g.status,
  g.current_question_index,
  g.question_started_at,
  g.created_at,
  (select count(*) from public.community_members cm where cm.community_id = g.community_id) as member_count,
  coalesce(
    (
      select jsonb_agg(
        jsonb_build_object(
          'user_id', s.user_id,
          'full_name', s.full_name,
          'correct', s.correct,
          'total', s.total
        )
        order by s.correct desc, s.total desc, s.full_name asc
      )
      from (
        select a.user_id, p.full_name,
          count(*) filter (where a.is_correct) as correct,
          count(*) as total
        from public.trivia_answers a
        join public.profiles p on p.id = a.user_id
        where a.game_id = g.id
        group by a.user_id, p.full_name
      ) s
    ),
    '[]'::jsonb
  ) as scores,
  case when g.status = 'active' then q.question end as current_question,
  case when g.status = 'active' then q.options end as current_options
from public.trivia_games g
join public.profiles host on host.id = g.host_id
left join public.trivia_questions q on q.id = g.question_ids[g.current_question_index + 1]
where exists (
  select 1 from public.community_members cm
  where cm.community_id = g.community_id and cm.user_id = auth.uid()
);

grant select on public.trivia_game_state to authenticated;

-- ============================================================
-- 6. start_trivia_game — owner/admin of the channel's Kuo only; one
-- unfinished game per channel at a time; picks 10 random active
-- question ids server-side so every player gets the same set.
-- Also drops an announcement message into the channel (stamped as the
-- host by the existing set_kuo_message_sender trigger — same
-- server-side snapshot path as every other kuo_message, not a
-- client-trusted sender).
-- ============================================================
create or replace function public.start_trivia_game(target_channel_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  target_community_id uuid;
  picked uuid[];
  new_game_id uuid;
begin
  if public.current_user_is_banned() then
    raise exception 'Banned users cannot start trivia games';
  end if;

  select kc.community_id into target_community_id
  from public.kuo_channels kc
  where kc.id = target_channel_id;

  if target_community_id is null then
    raise exception 'Channel not found';
  end if;

  if not exists (
    select 1 from public.community_members cm
    where cm.community_id = target_community_id
      and cm.user_id = auth.uid()
      and cm.role in ('owner', 'admin')
  ) then
    raise exception 'Only a Kuo owner or admin can start a trivia game';
  end if;

  if exists (
    select 1 from public.trivia_games g
    where g.channel_id = target_channel_id and g.status in ('lobby', 'active')
  ) then
    raise exception 'This channel already has an unfinished trivia game';
  end if;

  select array_agg(q.id) into picked
  from (
    select id from public.trivia_questions
    where active
    order by random()
    limit 10
  ) q;

  if coalesce(array_length(picked, 1), 0) < 10 then
    raise exception 'Not enough active trivia questions to start a game';
  end if;

  insert into public.trivia_games (community_id, channel_id, host_id, question_ids)
  values (target_community_id, target_channel_id, auth.uid(), picked)
  returning id into new_game_id;

  -- Channel announcement, stamped as the host by the
  -- set_kuo_message_sender trigger (sender identity is never trusted
  -- from the caller — the trigger overwrites it from auth.uid()).
  insert into public.kuo_messages (community_id, channel_id, content)
  values (
    target_community_id,
    target_channel_id,
    '🎯 Trivia is starting in this channel — open the game room!'
  );

  return new_game_id;
end;
$$;

revoke execute on function public.start_trivia_game(uuid) from public;
grant execute on function public.start_trivia_game(uuid) to authenticated;

-- ============================================================
-- 7. begin_trivia_question — host only; moves lobby → active on the
-- first call and starts the clock on question 0.
-- ============================================================
create or replace function public.begin_trivia_question(target_game_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  g public.trivia_games%rowtype;
begin
  if public.current_user_is_banned() then
    raise exception 'Banned users cannot control trivia games';
  end if;

  select * into g from public.trivia_games where id = target_game_id for update;

  if g.id is null then
    raise exception 'Game not found';
  end if;

  if g.host_id <> auth.uid() then
    raise exception 'Only the host can begin the game';
  end if;

  if g.status = 'finished' then
    raise exception 'This game is already finished';
  end if;

  if g.status = 'active' then
    raise exception 'The game is already active';
  end if;

  if g.current_question_index > 9 then
    raise exception 'No more questions in this game';
  end if;

  update public.trivia_games
  set status = 'active', question_started_at = now()
  where id = target_game_id;
end;
$$;

revoke execute on function public.begin_trivia_question(uuid) from public;
grant execute on function public.begin_trivia_question(uuid) to authenticated;

-- ============================================================
-- 8. answer_trivia_question — any member of the game's Kuo, inside
-- the 20-second window (ANSWER_WINDOW below — the client countdown is
-- a visual aid only; THIS check is the actual enforcement). One answer
-- per player per question; is_correct is computed server-side against
-- the bank so correct_index never has to leave the database.
-- ============================================================
create or replace function public.answer_trivia_question(target_game_id uuid, chosen smallint)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  -- The answer window: 20 seconds from question_started_at. Keep the
  -- client's countdown bar in sync with this constant.
  answer_window constant interval := interval '20 seconds';
  g public.trivia_games%rowtype;
  current_question_id uuid;
  correct smallint;
begin
  if public.current_user_is_banned() then
    raise exception 'Banned users cannot answer trivia questions';
  end if;

  if chosen is null or chosen < 0 or chosen > 3 then
    raise exception 'Answer must be one of the four options';
  end if;

  select * into g from public.trivia_games where id = target_game_id for update;

  if g.id is null then
    raise exception 'Game not found';
  end if;

  if g.status <> 'active' then
    raise exception 'This game is not accepting answers';
  end if;

  if not exists (
    select 1 from public.community_members cm
    where cm.community_id = g.community_id and cm.user_id = auth.uid()
  ) then
    raise exception 'Only members of this Kuo can answer';
  end if;

  if g.question_started_at is null or now() - g.question_started_at > answer_window then
    raise exception 'The answer window for this question has closed';
  end if;

  if exists (
    select 1 from public.trivia_answers a
    where a.game_id = g.id
      and a.question_index = g.current_question_index
      and a.user_id = auth.uid()
  ) then
    raise exception 'You already answered this question';
  end if;

  current_question_id := g.question_ids[g.current_question_index + 1];

  select q.correct_index into correct
  from public.trivia_questions q
  where q.id = current_question_id;

  insert into public.trivia_answers (game_id, question_index, user_id, selected_index, is_correct)
  values (g.id, g.current_question_index, auth.uid(), chosen, chosen = correct);
end;
$$;

revoke execute on function public.answer_trivia_question(uuid, smallint) from public;
grant execute on function public.answer_trivia_question(uuid, smallint) to authenticated;

-- ============================================================
-- 9. advance_trivia_question — host only; moves to the next question
-- and restarts the clock, or finishes the game when advancing past
-- the last question (index 9 → finished).
-- ============================================================
create or replace function public.advance_trivia_question(target_game_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  g public.trivia_games%rowtype;
begin
  if public.current_user_is_banned() then
    raise exception 'Banned users cannot control trivia games';
  end if;

  select * into g from public.trivia_games where id = target_game_id for update;

  if g.id is null then
    raise exception 'Game not found';
  end if;

  if g.host_id <> auth.uid() then
    raise exception 'Only the host can advance the game';
  end if;

  if g.status <> 'active' then
    raise exception 'Only an active game can be advanced';
  end if;

  if g.current_question_index >= 9 then
    update public.trivia_games
    set status = 'finished', question_started_at = null
    where id = target_game_id;
  else
    update public.trivia_games
    set current_question_index = g.current_question_index + 1,
        question_started_at = now()
    where id = target_game_id;
  end if;
end;
$$;

revoke execute on function public.advance_trivia_question(uuid) from public;
grant execute on function public.advance_trivia_question(uuid) to authenticated;

-- ============================================================
-- 10. cancel_trivia_game — host only; ends the game wherever it is
-- (lobby or mid-round).
-- ============================================================
create or replace function public.cancel_trivia_game(target_game_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  g public.trivia_games%rowtype;
begin
  if public.current_user_is_banned() then
    raise exception 'Banned users cannot control trivia games';
  end if;

  select * into g from public.trivia_games where id = target_game_id for update;

  if g.id is null then
    raise exception 'Game not found';
  end if;

  if g.host_id <> auth.uid() then
    raise exception 'Only the host can cancel the game';
  end if;

  if g.status = 'finished' then
    raise exception 'This game is already finished';
  end if;

  update public.trivia_games
  set status = 'finished', question_started_at = null
  where id = target_game_id;
end;
$$;

revoke execute on function public.cancel_trivia_game(uuid) from public;
grant execute on function public.cancel_trivia_game(uuid) to authenticated;

-- ============================================================
-- 11. Realtime: the game room subscribes to game-row updates
-- (question advances, status flips) and answer inserts (live answer
-- counts / score refreshes), same postgres-changes delivery mechanism
-- as kuo_messages.
-- ============================================================
alter publication supabase_realtime add table public.trivia_games;
alter publication supabase_realtime add table public.trivia_answers;
