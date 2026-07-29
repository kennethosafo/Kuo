-- Kuo: Notes — Instagram Notes-style 24h text statuses that live on a
-- rail above the DM inbox. One active note per user: posting a new
-- note REPLACES the old one (upsert on the unique user_id), which is
-- also what refreshes the 24h window — the client sends created_at
-- explicitly in the upsert payload because PostgREST's
-- merge-duplicates upsert only updates the columns it was sent, so
-- relying on the column default would leave the original timestamp in
-- place and the replacement would keep expiring on the old clock.
--
-- Expiry is a VIEW FILTER in notes_feed below (created_at > now() -
-- interval '24 hours'), exactly the posture stories took in
-- 0010_stories.sql: no deletion sweep, expired rows are simply never
-- surfaced and are harmless left behind — a "delete your note" is the
-- only real deletion.
--
-- Visibility is the connections graph (0054_connections.sql): you see
-- your own note plus notes from people you share an ACCEPTED
-- connection with. Connections are symmetric in effect (one row per
-- pair, user_low/user_high sorted), so the rule is expressed against
-- the sorted pair columns and direction never matters.
--
-- No realtime publication — the rail refetches on inbox focus, same as
-- the conversation list.
--
-- Run after 0099_student_tools.sql.

-- ============================================================
-- 1. notes
-- ============================================================
create table public.notes (
  id uuid primary key default gen_random_uuid(),
  -- UNIQUE is what makes "one active note per user" a hard DB
  -- guarantee: a new note upserts on conflict (user_id) instead of
  -- stacking, and the pair (user_id) is the upsert target the client
  -- passes as onConflict.
  user_id uuid not null references public.profiles (id) on delete cascade unique,
  content text not null check (char_length(trim(content)) between 1 and 60),
  created_at timestamptz not null default now()
);

alter table public.notes enable row level security;

-- Read: your own note, or any note whose author shares an accepted
-- connection with you. Same canonical 'accepted' status semantics as
-- every other connections consumer (0054); pending requests grant
-- nothing.
create policy "notes_select_own_and_connections" on public.notes
  for select using (
    user_id = auth.uid()
    or exists (
      select 1 from public.connections c
      where c.status = 'accepted'
        and c.user_low = least(auth.uid(), notes.user_id)
        and c.user_high = greatest(auth.uid(), notes.user_id)
    )
  );

-- Write: your own row only, ban-checked on insert like every other
-- write path (0075/0076). Update/delete need no ban check — editing or
-- clearing your own note can't harass anyone.
create policy "notes_insert_own" on public.notes
  for insert with check (user_id = auth.uid() and not public.current_user_is_banned());

create policy "notes_update_own" on public.notes
  for update using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy "notes_delete_own" on public.notes
  for delete using (user_id = auth.uid());

-- ============================================================
-- 2. notes_feed — unexpired notes with author identity for the rail.
-- security_invoker = false (house style for every feed view), so the
-- view runs AS ITS OWNER and the notes table's own RLS does NOT apply
-- inside it — the connections visibility rule is therefore duplicated
-- verbatim in the WHERE clause here (with auth.uid() still reading the
-- caller's JWT claim). Keep the two in sync if either ever changes.
-- Author name/avatar are a LIVE join on profiles, not a snapshot —
-- a note only lives 24h, so there's no historical identity to
-- preserve the way posts/stories do.
-- ============================================================
create view public.notes_feed
with (security_invoker = false)
as
select
  n.id,
  n.user_id,
  n.content,
  n.created_at,
  p.full_name as author_full_name,
  p.avatar_url as author_avatar_url
from public.notes n
join public.profiles p on p.id = n.user_id
where n.created_at > now() - interval '24 hours'
  and (
    n.user_id = auth.uid()
    or exists (
      select 1 from public.connections c
      where c.status = 'accepted'
        and c.user_low = least(auth.uid(), n.user_id)
        and c.user_high = greatest(auth.uid(), n.user_id)
    )
  )
order by n.created_at desc;

grant select on public.notes_feed to authenticated;
