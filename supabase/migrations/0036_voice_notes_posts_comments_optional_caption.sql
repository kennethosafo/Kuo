-- Kuo: voice notes, phase 2 follow-up. 0035_voice_notes_posts_comments.sql
-- deliberately kept posts.content/comments.content required, reasoning
-- that a voice note was an additional attachment alongside a mandatory
-- caption rather than a replacement — mirroring how image_url already
-- worked (an attachment next to required text), not chat's model
-- (where audio_url can stand in for content entirely).
--
-- Live testing showed that reasoning was wrong in practice: forcing a
-- caption just to post a voice note reads as a bug, not a feature, and
-- breaks the "hold, speak, release, done" flow the whole rest of this
-- feature is built around. This migration relaxes content to be
-- optional specifically when audio_url is present — same
-- content-or-media shape chat already uses (0028_chat_media.sql) —
-- while leaving image-only/poll-only posts exactly as required as
-- they've always been (nobody flagged those, so left alone).
--
-- Run after 0035_voice_notes_posts_comments.sql.
-- Idempotent throughout so it can be safely re-run after a partial
-- failure (see 0027/0028/0031's postmortems).

-- ============================================================
-- 1. posts: drop the NOT NULL + inline length check on content,
-- replace with a content-or-audio check — content is still required
-- and length-bounded whenever it's provided, just no longer mandatory
-- when audio_url is present.
-- ============================================================
alter table public.posts alter column content drop not null;
alter table public.posts drop constraint if exists posts_content_check;

alter table public.posts drop constraint if exists posts_content_or_audio_check;
alter table public.posts add constraint posts_content_or_audio_check
  check (
    (content is not null and char_length(trim(content)) between 1 and 2000)
    or audio_url is not null
  );

-- ============================================================
-- 2. comments: same shape.
-- ============================================================
alter table public.comments alter column content drop not null;
alter table public.comments drop constraint if exists comments_content_check;

alter table public.comments drop constraint if exists comments_content_or_audio_check;
alter table public.comments add constraint comments_content_or_audio_check
  check (
    (content is not null and char_length(trim(content)) between 1 and 1000)
    or audio_url is not null
  );
