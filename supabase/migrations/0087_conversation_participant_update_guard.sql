-- Kuo: SECURITY FIX — conversation_participants_update_own (0011) had
-- no column-level guard, the exact bug class already fixed for
-- community_members in 0052. RLS is row-level only: once your own
-- participant row is reachable (`user_id = auth.uid()`), the policy
-- lets you rewrite ANY column on it — including conversation_id.
-- Pointing your row at someone else's conversation id makes you a
-- participant there: messages_select_participant /
-- messages_insert_participant (0011) immediately pass, so you can
-- read and send in that DM. Conversation ids are unguessable UUIDs,
-- which is the only thing that kept this theoretical — but any leaked
-- id (logs, screenshots, a shared device, a support paste) was a
-- permanent key to that conversation, with no way to revoke it short
-- of deleting the conversation.
--
-- Fix: same "RLS decides who, a trigger decides what" split as 0052 —
-- your own participant row may only ever change last_read_at (the
-- read-receipt bump, the only thing the client ever updates —
-- src/lib/messages.ts markConversationReadRequest). conversation_id
-- and user_id are immutable through the client path.
--
-- Run after 0086_kuo_invite_code_exposure_fix.sql.

create or replace function public.guard_conversation_participant_update()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.conversation_id is distinct from old.conversation_id
    or new.user_id is distinct from old.user_id
  then
    raise exception 'You can only update your own read timestamp';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_guard_conversation_participant_update on public.conversation_participants;
create trigger trg_guard_conversation_participant_update
  before update on public.conversation_participants
  for each row execute function public.guard_conversation_participant_update();
