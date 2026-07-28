-- Kuo: voice notes, chat surfaces first (DMs + Kuo chat) — per the
-- working-style request, this ships and gets confirmed end-to-end
-- before the same pattern rolls out to posts/comments in a later
-- migration.
--
-- Voice notes are recorded clips, uploaded and played back like any
-- other attachment — NOT the view-once ephemeral system from
-- 0028_chat_media.sql. That system exists specifically for
-- disappear-after-viewing photos/videos in a PRIVATE bucket; voice
-- notes are ordinary persistent messages (same as WhatsApp/Telegram/
-- iMessage — you can replay a voice note anytime), so they get their
-- own PUBLIC bucket and their own columns, same pattern as
-- post-images/story-images, not the chat-media pattern.
--
-- Run after 0033_kuo_privacy_and_invites.sql.
-- Idempotent throughout so it can be safely re-run after a partial
-- failure (see 0027/0028/0031's postmortems).

-- ============================================================
-- 1. voice-notes storage bucket. Public + upload_token-keyed, same
-- shape as post-images: insert+select+delete, no upsert (every
-- recording is a brand new uniquely-named file).
-- ============================================================
insert into storage.buckets (id, name, public)
values ('voice-notes', 'voice-notes', true)
on conflict (id) do nothing;

drop policy if exists "voice_notes_insert_own" on storage.objects;
create policy "voice_notes_insert_own" on storage.objects
  for insert with check (
    bucket_id = 'voice-notes'
    and (storage.foldername(name))[1] = (
      select upload_token::text from public.profiles where id = auth.uid()
    )
  );

drop policy if exists "voice_notes_select_own" on storage.objects;
create policy "voice_notes_select_own" on storage.objects
  for select using (
    bucket_id = 'voice-notes'
    and (storage.foldername(name))[1] = (
      select upload_token::text from public.profiles where id = auth.uid()
    )
  );

drop policy if exists "voice_notes_delete_own" on storage.objects;
create policy "voice_notes_delete_own" on storage.objects
  for delete using (
    bucket_id = 'voice-notes'
    and (storage.foldername(name))[1] = (
      select upload_token::text from public.profiles where id = auth.uid()
    )
  );

-- ============================================================
-- 2. messages (DMs): a voice note can stand alone (like a photo
-- message today) or carry a short caption — extends the existing
-- content-or-media check rather than replacing it. Mutually exclusive
-- with media_path (not both a photo/video AND a voice note on one
-- message). 5-minute cap for chat (longer than the 2-minute cap
-- planned for posts/comments — conversational voice notes run longer).
-- ============================================================
alter table public.messages add column if not exists audio_url text;
alter table public.messages add column if not exists audio_duration_seconds integer;

alter table public.messages drop constraint if exists messages_audio_consistency_check;
alter table public.messages add constraint messages_audio_consistency_check
  check (
    (audio_url is null) = (audio_duration_seconds is null)
    and (audio_duration_seconds is null or audio_duration_seconds between 1 and 300)
    and (audio_url is null or media_path is null)
  );

alter table public.messages drop constraint if exists messages_content_or_media_check;
alter table public.messages add constraint messages_content_or_media_check
  check (
    (content is not null and char_length(trim(content)) between 1 and 1000)
    or media_path is not null
    or audio_url is not null
  );

-- ============================================================
-- 3. kuo_messages: identical shape to messages above.
-- ============================================================
alter table public.kuo_messages add column if not exists audio_url text;
alter table public.kuo_messages add column if not exists audio_duration_seconds integer;

alter table public.kuo_messages drop constraint if exists kuo_messages_audio_consistency_check;
alter table public.kuo_messages add constraint kuo_messages_audio_consistency_check
  check (
    (audio_url is null) = (audio_duration_seconds is null)
    and (audio_duration_seconds is null or audio_duration_seconds between 1 and 300)
    and (audio_url is null or media_path is null)
  );

alter table public.kuo_messages drop constraint if exists kuo_messages_content_or_media_check;
alter table public.kuo_messages add constraint kuo_messages_content_or_media_check
  check (
    (content is not null and char_length(trim(content)) between 1 and 1000)
    or media_path is not null
    or audio_url is not null
  );

-- ============================================================
-- 4. kuo_messages_with_reply_count: append audio columns. Column
-- order matches 0029_year_level_visibility.sql exactly, new columns
-- appended after viewed_by_me.
-- ============================================================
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
  m.audio_duration_seconds
from public.kuo_messages m
where m.parent_message_id is null
  and exists (
    select 1 from public.community_members cm
    where cm.community_id = m.community_id and cm.user_id = auth.uid()
  )
order by m.created_at asc;

grant select on public.kuo_messages_with_reply_count to authenticated;
