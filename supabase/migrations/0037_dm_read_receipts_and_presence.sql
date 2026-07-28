-- Kuo: DM read receipts + a simple online/offline presence heuristic,
-- plus the data conversations_with_preview needs to support a total
-- unread badge on the Messages tab bar icon.
--
-- Presence is a cheap last-active timestamp, not true real-time
-- presence (no persistent connection, no new tables) — profiles.
-- last_active_at is bumped periodically by the client while the app is
-- open (see AuthProvider's heartbeat) and read back through the
-- existing conversations_with_preview view, same "never expose raw
-- profiles, only curated view columns" pattern as other_user_name/
-- other_user_avatar_url already use (see 0011/0016's reasoning:
-- profiles' own RLS only allows reading your OWN row, so the other
-- participant's fields only ever reach the client through this
-- security_invoker=false view).
--
-- Read receipts reuse the same view: other_user_last_read_at lets the
-- thread screen compare against each of MY OWN sent messages'
-- created_at client-side (message.created_at <= other_user_last_read_at
-- means they've seen it) — no per-message column needed.
--
-- The tab bar's total unread badge just sums unread_count across all
-- rows of this same view — no schema change needed for that part,
-- it's purely a client-side aggregation.
--
-- Run after 0036_voice_notes_posts_comments_optional_caption.sql.
-- Idempotent throughout so it can be safely re-run after a partial
-- failure (see 0027/0028/0031's postmortems).

alter table public.profiles add column if not exists last_active_at timestamptz;

create or replace view public.conversations_with_preview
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
  select m.content, m.created_at
  from public.messages m
  where m.conversation_id = c.id
  order by m.created_at desc
  limit 1
) lm on true
order by coalesce(lm.created_at, c.created_at) desc;

grant select on public.conversations_with_preview to authenticated;
