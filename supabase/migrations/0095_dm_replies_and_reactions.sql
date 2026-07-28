-- ============================================================
-- DM quote-replies + emoji reactions.
--
-- Quote-replies are WhatsApp-style inline quotes, NOT a separate
-- thread view like kuo_messages.parent_message_id (0023/0041): a
-- reply is an ordinary message in the same flat stream that happens
-- to carry a parent_message_id pointing at the message it answers.
-- ON DELETE SET NULL mirrors shared_post_id/shared_event_id (0081/
-- 0082/0094): deleting the parent never takes the reply down with
-- it — the reply survives and the client falls back to an
-- "Original message deleted" quote block.
--
-- Reactions are the DM analogue of story_reactions (0085): the same
-- fixed six-emoji set (no free-form emoji, no reaction "shop" to
-- maintain), one reaction per user per message (unique constraint —
-- WhatsApp-style, not Slack-style multi-react). Tapping the emoji
-- you already reacted with removes it; picking a different one
-- replaces it.
--
-- Deliberately different from story reactions in two ways:
--   * visibility: story reactions are private (reactor + author
--     only); DM reactions are visible to BOTH conversation
--     participants — a 1:1 thread has no "audience" to hide counts
--     from, and grouped count chips under the bubble are the whole
--     point of the feature.
--   * notifications: reactions produce NO notifications and do NOT
--     affect inbox previews (conversations_with_preview is untouched)
--     — a reaction is a lightweight acknowledgement, not a message;
--     buzzing the other person for it would defeat that.
--
-- replace = delete + insert, no UPDATE policy: a single-call upsert
-- (story reactions' approach) needs its ON CONFLICT DO UPDATE path
-- covered by an UPDATE policy, but a message_reactions row's only
-- possible writer is the user who created it (unique on
-- (message_id, user_id), insert check pins user_id = auth.uid()),
-- so a client-side delete-then-insert has no lost-update race to
-- guard against, and skipping the UPDATE policy keeps the writable
-- surface smaller.
-- ============================================================

alter table public.messages
  add column parent_message_id uuid references public.messages (id) on delete set null;

-- A reply must stay inside the same DM. Without this trigger, a user
-- who happened to know another message UUID could attach it as a quote
-- to a message in their own conversation. That would not grant read
-- access, but it would create an invalid cross-conversation link.
create or replace function public.validate_dm_reply_parent()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  parent_conversation_id uuid;
begin
  if new.parent_message_id is null then
    return new;
  end if;

  select conversation_id into parent_conversation_id
  from public.messages
  where id = new.parent_message_id;

  if parent_conversation_id is null or parent_conversation_id <> new.conversation_id then
    raise exception 'Replies must reference a message in the same conversation';
  end if;

  return new;
end;
$$;

create trigger trg_validate_dm_reply_parent
  before insert or update of parent_message_id, conversation_id on public.messages
  for each row execute function public.validate_dm_reply_parent();

create table public.message_reactions (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.messages (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  -- Same fixed set as story_reactions (0085) — keep the two check
  -- constraints in sync.
  emoji text not null check (emoji in ('❤️', '😂', '🔥', '👏', '😮', '💯')),
  created_at timestamptz not null default now(),
  unique (message_id, user_id)
);

create index message_reactions_message_id_idx on public.message_reactions (message_id);

alter table public.message_reactions enable row level security;

-- No SECURITY DEFINER helper needed here (unlike 0085): stories has
-- NO select policy at all, so a policy subquery on it always saw zero
-- rows; messages DOES have messages_select_participant (0011), so an
-- exists() on messages inside these policies runs with the caller's
-- own rights and returns exactly the messages in their conversations —
-- which is precisely the visibility boundary we want. Non-participants
-- see zero messages, hence zero reactions, and fail the insert check.
create policy "message_reactions_select_participant" on public.message_reactions
  for select using (
    exists (
      select 1 from public.messages m
      where m.id = message_reactions.message_id
    )
  );

create policy "message_reactions_insert_own_participant" on public.message_reactions
  for insert with check (
    user_id = auth.uid()
    and not public.current_user_is_banned()
    and exists (
      select 1 from public.messages m
      where m.id = message_reactions.message_id
    )
  );

create policy "message_reactions_delete_own" on public.message_reactions
  for delete using (user_id = auth.uid());

-- No UPDATE policy by design — see the header. Replacing your
-- reaction is a delete of your own row plus a fresh insert.

-- Live reaction chips on the open thread. messages is already
-- published (0011); Realtime enforces the SELECT policy above, so
-- clients only ever receive reaction events for their own
-- conversations.
alter publication supabase_realtime add table public.message_reactions;
