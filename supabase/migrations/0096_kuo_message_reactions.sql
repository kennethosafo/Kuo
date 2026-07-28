-- Group-message reactions: the same curated quick-reaction set used
-- in DMs, scoped to current Kuo members. Reactions are visible to
-- everyone in that Kuo channel, but never outside it.
create table public.kuo_message_reactions (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.kuo_messages (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  emoji text not null check (emoji in ('❤️', '😂', '🔥', '👏', '😮', '💯')),
  created_at timestamptz not null default now(),
  unique (message_id, user_id)
);

create index kuo_message_reactions_message_id_idx on public.kuo_message_reactions (message_id);
alter table public.kuo_message_reactions enable row level security;

-- Kuo messages already have member-only RLS. Using that relation here
-- keeps one authoritative membership boundary for reads and writes.
create policy "kuo_message_reactions_select_member" on public.kuo_message_reactions
  for select using (
    exists (select 1 from public.kuo_messages m where m.id = message_id)
  );

create policy "kuo_message_reactions_insert_own_member" on public.kuo_message_reactions
  for insert with check (
    user_id = auth.uid()
    and not public.current_user_is_banned()
    and exists (select 1 from public.kuo_messages m where m.id = message_id)
  );

create policy "kuo_message_reactions_delete_own" on public.kuo_message_reactions
  for delete using (user_id = auth.uid());

alter publication supabase_realtime add table public.kuo_message_reactions;
