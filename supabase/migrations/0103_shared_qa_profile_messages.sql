-- Kuo: share your Q&A link INSIDE the app (DMs + Kuo channels) as a
-- tappable card, mirroring shared posts (0081) and shared events
-- (0094). Until now Q&A sharing was OS-share-sheet text only — a raw
-- URL, no card, and no way to drop it into a chat. This is also the
-- FIRST share-to-Kuo-channel path for any content type; the column
-- shape matches the DM side exactly so post/event Kuo sharing can
-- follow the same pattern later.
--
-- on delete set null (not cascade), same posture as 0081/0094: if the
-- Q&A owner's account is deleted, the message survives and the bubble
-- falls back to its plain-text content. The client always sends
-- fallback content ('Ask me anything on Kuo'), which is also what
-- keeps that set-null update from tripping the content checks.
--
-- No RLS changes: reads/writes ride the existing participant/member
-- policies, and what the card reveals at read time (name + avatar) is
-- fetched through profile_view, which is already the public-profile
-- read path everywhere else in the app.
--
-- Run after 0102_group_dms.sql.

alter table public.messages
  add column shared_profile_id uuid references public.profiles (id) on delete set null;

alter table public.kuo_messages
  add column shared_profile_id uuid references public.profiles (id) on delete set null;

-- Content checks enumerate the ways a message can be non-empty; the
-- new reference gets its own clause in each for symmetry with
-- shared_post_id/shared_event_id (0094's amendment for messages,
-- 0034's definition for kuo_messages).
alter table public.messages drop constraint messages_content_or_media_check;
alter table public.messages add constraint messages_content_or_media_check
  check (
    (content is not null and char_length(trim(content)) between 1 and 1000)
    or media_path is not null
    or audio_url is not null
    or shared_post_id is not null
    or shared_event_id is not null
    or shared_profile_id is not null
  );

alter table public.kuo_messages drop constraint kuo_messages_content_or_media_check;
alter table public.kuo_messages add constraint kuo_messages_content_or_media_check
  check (
    (content is not null and char_length(trim(content)) between 1 and 1000)
    or media_path is not null
    or audio_url is not null
    or shared_profile_id is not null
  );

-- Kuo chat reads through this view (0042, latest definition), so the
-- card reference must ride along — appended as a trailing column per
-- the CREATE OR REPLACE column-order rule.
create or replace view public.kuo_messages_with_reply_count
with (security_invoker = false)
as
select
  m.id,
  m.community_id,
  m.sender_id,
  m.sender_display_name,
  m.sender_avatar_url,
  m.content,
  m.parent_message_id,
  m.created_at,
  (m.sender_id = auth.uid()) as is_mine,
  (select count(*) from public.kuo_messages r where r.parent_message_id = m.id) as reply_count,
  m.media_path,
  m.media_type,
  m.view_once,
  (
    m.sender_id = auth.uid()
    or exists (
      select 1 from public.kuo_message_views v
      where v.message_id = m.id and v.viewer_id = auth.uid()
    )
  ) as viewed_by_me,
  m.audio_url,
  m.audio_duration_seconds,
  m.pinned_at,
  m.channel_id,
  m.shared_profile_id
from public.kuo_messages m
where m.parent_message_id is null
  and exists (
    select 1 from public.community_members cm
    where cm.community_id = m.community_id and cm.user_id = auth.uid()
  )
order by m.created_at asc;

grant select on public.kuo_messages_with_reply_count to authenticated;
