-- Kuo: fix the inbox preview for media/voice messages. Since 0028
-- (view-once chat media) and 0034 (voice notes), a conversation's most
-- recent message can have null content — conversations_with_preview
-- passed that null through as last_message, so the inbox fell back to
-- its empty-conversation copy ("Say hi") even though the conversation
-- clearly wasn't empty. Label those messages instead, the same way
-- WhatsApp/Telegram preview "Photo" / "Video" / "Voice note".
--
-- Only the lm lateral and the last_message expression change; column
-- names, order, and everything else match 0037 exactly.
--
-- Run after 0037_dm_read_receipts_and_presence.sql.
-- Idempotent (create or replace view; see 0027/0028/0031's postmortems).

create or replace view public.conversations_with_preview
with (security_invoker = false)
as
select
  c.id as conversation_id,
  c.created_at,
  other.user_id as other_user_id,
  other.full_name as other_user_name,
  coalesce(
    lm.content,
    case
      when lm.audio_url is not null then 'Voice note'
      when lm.media_type = 'video' then 'Video'
      when lm.media_path is not null then 'Photo'
    end
  ) as last_message,
  lm.created_at as last_message_at,
  (
    select count(*)
    from public.messages m
    where m.conversation_id = c.id
      and m.sender_id <> auth.uid()
      and m.created_at > coalesce(mine.last_read_at, 'epoch'::timestamptz)
  ) as unread_count,
  other.avatar_url as other_user_avatar_url,
  other.last_read_at as other_user_last_read_at,
  other.last_active_at as other_user_last_active_at
from public.conversations c
join public.conversation_participants mine
  on mine.conversation_id = c.id and mine.user_id = auth.uid()
join lateral (
  select cp.user_id, pr.full_name, pr.avatar_url, cp.last_read_at, pr.last_active_at
  from public.conversation_participants cp
  join public.profiles pr on pr.id = cp.user_id
  where cp.conversation_id = c.id and cp.user_id <> auth.uid()
  limit 1
) other on true
left join lateral (
  select m.content, m.created_at, m.audio_url, m.media_path, m.media_type
  from public.messages m
  where m.conversation_id = c.id
  order by m.created_at desc
  limit 1
) lm on true
order by coalesce(lm.created_at, c.created_at) desc;

grant select on public.conversations_with_preview to authenticated;
