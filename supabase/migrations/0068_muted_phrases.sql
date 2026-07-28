-- "Mute phrases" — unlike blocking/hidden-categories, this is a pure
-- client-side content filter (posts still fully load; the app filters
-- displayed text against this list), so all this needs server-side is
-- somewhere to durably store each user's own phrase list. Same
-- "full CRUD on your own rows only" posture as notification_mutes.

create table public.muted_phrases (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  phrase text not null check (char_length(trim(phrase)) between 1 and 60),
  created_at timestamptz not null default now(),
  unique (user_id, phrase)
);

create index muted_phrases_user_id_idx on public.muted_phrases (user_id);

alter table public.muted_phrases enable row level security;

create policy "muted_phrases_select_own" on public.muted_phrases
  for select using (user_id = auth.uid());

create policy "muted_phrases_insert_own" on public.muted_phrases
  for insert with check (user_id = auth.uid());

create policy "muted_phrases_delete_own" on public.muted_phrases
  for delete using (user_id = auth.uid());
