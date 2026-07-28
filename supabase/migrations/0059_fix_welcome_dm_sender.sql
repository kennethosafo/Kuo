-- Kuo: FIX — send_welcome_dm's messages insert was silently getting
-- its sender_id overwritten by trg_set_message_sender (0011), which
-- unconditionally stamps new.sender_id := auth.uid() on every insert.
-- In the real flow that's the NEW USER completing their own profile,
-- not the official account — so the welcome message would have been
-- sent from the new user to themselves, not from Kuo. Caught live
-- 2026-07-22 testing the trigger before ever letting a real signup
-- hit it. Same "temporarily disable the auth.uid()-stamping trigger
-- around a system-authored write" pattern already used for
-- kuo_messages elsewhere in this project.
-- Run after 0058_official_kuo_account.sql.

create or replace function public.send_welcome_dm()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  official_id uuid;
  conv_id uuid;
begin
  select id into official_id from public.profiles where is_official = true limit 1;

  if official_id is null or official_id = new.id then
    return new;
  end if;

  insert into public.conversations default values returning id into conv_id;

  insert into public.conversation_participants (conversation_id, user_id)
  values (conv_id, new.id), (conv_id, official_id);

  alter table public.messages disable trigger trg_set_message_sender;

  insert into public.messages (conversation_id, sender_id, content)
  values (
    conv_id,
    official_id,
    'Welcome to Kuo! This is your whole campus in one place — share on Kasa, find your people in a Kuo, and keep up with what''s happening in Events. If anything ever feels off or you''ve got feedback, just reply here — we read every message.'
  );

  alter table public.messages enable trigger trg_set_message_sender;

  return new;
end;
$$;
