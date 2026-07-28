-- Kuo: Direct Messages. 1:1 only for the MVP (no group DMs) — every
-- conversation has exactly 2 participants, enforced by
-- get_or_create_dm() below rather than a table constraint, since
-- Postgres can't express "exactly 2 rows in another table" as a CHECK.
-- Run after 0010_stories.sql.

-- ============================================================
-- 1. conversations + conversation_participants
-- ============================================================
create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now()
);

create table public.conversation_participants (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  -- Bumped to now() by the client when the thread is opened; drives
  -- the inbox's unread badge (messages after this timestamp, not from
  -- me, count as unread). Null means "never opened" — everything unread.
  last_read_at timestamptz,
  unique (conversation_id, user_id)
);

create index conversation_participants_conversation_id_idx on public.conversation_participants (conversation_id);
create index conversation_participants_user_id_idx on public.conversation_participants (user_id);

-- Both tables' RLS enabled, and conversation_participants' own
-- policies created, before conversations' policy below — that policy
-- references conversation_participants in an exists() check, so the
-- table (and ideally its policies) must already exist first.
alter table public.conversations enable row level security;
alter table public.conversation_participants enable row level security;

-- Deliberately narrow: only your OWN participant row, never the other
-- person's. This is enough to satisfy the exists() checks in
-- conversations'/messages' policies (they filter cp.user_id =
-- auth.uid() too) — RLS on a table referenced inside another table's
-- policy still applies, so without this, those checks would see zero
-- rows and lock everyone out of their own conversations. The other
-- participant's identity is only ever surfaced through
-- conversations_with_preview below (a security_invoker=false view,
-- same "read only through the view" pattern as feed_posts).
create policy "conversation_participants_select_own" on public.conversation_participants
  for select using (user_id = auth.uid());

create policy "conversation_participants_update_own" on public.conversation_participants
  for update using (user_id = auth.uid()) with check (user_id = auth.uid());

-- No insert policy here — both rows are created together by
-- get_or_create_dm() (SECURITY DEFINER, bypasses RLS), never inserted
-- directly by the client.

-- No insert policy on conversations either, same reasoning.
create policy "conversations_select_participant" on public.conversations
  for select using (
    exists (
      select 1 from public.conversation_participants cp
      where cp.conversation_id = conversations.id and cp.user_id = auth.uid()
    )
  );

-- ============================================================
-- 2. get_or_create_dm — the only way a conversation comes into
-- existence. Finds an existing 2-person conversation between the
-- caller and other_user_id, or creates one.
-- ============================================================
create or replace function public.get_or_create_dm(other_user_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  existing_id uuid;
  new_id uuid;
begin
  if other_user_id = auth.uid() then
    raise exception 'Cannot start a conversation with yourself';
  end if;

  select cp1.conversation_id into existing_id
  from public.conversation_participants cp1
  where cp1.user_id = auth.uid()
    and exists (
      select 1 from public.conversation_participants cp2
      where cp2.conversation_id = cp1.conversation_id and cp2.user_id = other_user_id
    )
    and (
      select count(*) from public.conversation_participants cp3
      where cp3.conversation_id = cp1.conversation_id
    ) = 2
  limit 1;

  if existing_id is not null then
    return existing_id;
  end if;

  insert into public.conversations default values returning id into new_id;

  insert into public.conversation_participants (conversation_id, user_id)
  values (new_id, auth.uid()), (new_id, other_user_id);

  return new_id;
end;
$$;

grant execute on function public.get_or_create_dm(uuid) to authenticated;

-- ============================================================
-- 3. messages
-- ============================================================
create table public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  sender_id uuid not null references public.profiles (id) on delete cascade,
  content text not null check (char_length(trim(content)) between 1 and 1000),
  created_at timestamptz not null default now()
);

create index messages_conversation_id_idx on public.messages (conversation_id, created_at);

alter table public.messages enable row level security;

create policy "messages_select_participant" on public.messages
  for select using (
    exists (
      select 1 from public.conversation_participants cp
      where cp.conversation_id = messages.conversation_id and cp.user_id = auth.uid()
    )
  );

create policy "messages_insert_participant" on public.messages
  for insert with check (
    sender_id = auth.uid()
    and exists (
      select 1 from public.conversation_participants cp
      where cp.conversation_id = messages.conversation_id and cp.user_id = auth.uid()
    )
  );

-- Fills sender_id from the caller's own auth.uid(), same "never trust
-- a client-supplied identity" pattern as posts/comments/stories.
create function public.set_message_sender()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  new.sender_id := auth.uid();
  return new;
end;
$$;

create trigger trg_set_message_sender
  before insert on public.messages
  for each row execute function public.set_message_sender();

-- ============================================================
-- 4. conversations_with_preview — inbox read path: other participant,
-- last message, unread count. Same security_invoker=false pattern as
-- feed_posts/communities_with_membership, so it can read across
-- conversation_participants/messages/profiles despite their narrow
-- per-table policies above.
-- ============================================================
create view public.conversations_with_preview
with (security_invoker = false)
as
select
  c.id as conversation_id,
  c.created_at,
  other.user_id as other_user_id,
  other.full_name as other_user_name,
  lm.content as last_message,
  lm.created_at as last_message_at,
  (
    select count(*)
    from public.messages m
    where m.conversation_id = c.id
      and m.sender_id <> auth.uid()
      and m.created_at > coalesce(mine.last_read_at, 'epoch'::timestamptz)
  ) as unread_count
from public.conversations c
join public.conversation_participants mine
  on mine.conversation_id = c.id and mine.user_id = auth.uid()
join lateral (
  select cp.user_id, pr.full_name
  from public.conversation_participants cp
  join public.profiles pr on pr.id = cp.user_id
  where cp.conversation_id = c.id and cp.user_id <> auth.uid()
  limit 1
) other on true
left join lateral (
  select m.content, m.created_at
  from public.messages m
  where m.conversation_id = c.id
  order by m.created_at desc
  limit 1
) lm on true
order by coalesce(lm.created_at, c.created_at) desc;

grant select on public.conversations_with_preview to authenticated;

-- ============================================================
-- 5. Realtime: broadcast INSERTs on messages to subscribed clients
-- (filtered to their own conversations by the SELECT policy above —
-- Realtime enforces RLS the same as a normal query).
-- ============================================================
alter publication supabase_realtime add table public.messages;
