-- Kuo: video Stories + optional caption overlay (Task 1, in-app camera).
-- Stories were photo-only until now (image_url not null). Adds a
-- video_url alternative and a media_type discriminator, following the
-- same content-or-media shape used by messages/kuo_messages
-- (0028_chat_media.sql) — except here it's image-or-video, since a
-- story always has exactly one piece of media, never neither.
--
-- caption is a simple text overlay: rendered on top of the media by
-- the viewer at render time, NOT composited into the image/video
-- pixels. Baking text into a photo would need an extra
-- capture/composite step; baking it into a video would need real
-- frame-level rendering (ffmpeg or similar) — neither is "low lift".
-- Rendering as an overlay works identically for both media types with
-- no new dependency, which is why this was chosen over pixel-burning.
--
-- Run after 0043_kuo_channel_update_guard.sql.

alter table public.stories alter column image_url drop not null;
alter table public.stories add column if not exists video_url text;
alter table public.stories add column if not exists media_type text not null default 'image';
alter table public.stories add column if not exists caption text;

alter table public.stories drop constraint if exists stories_media_type_check;
alter table public.stories add constraint stories_media_type_check
  check (media_type in ('image', 'video'));

alter table public.stories drop constraint if exists stories_media_consistency_check;
alter table public.stories add constraint stories_media_consistency_check
  check (
    (media_type = 'image' and image_url is not null and video_url is null)
    or (media_type = 'video' and video_url is not null and image_url is null)
  );

alter table public.stories drop constraint if exists stories_caption_check;
alter table public.stories add constraint stories_caption_check
  check (caption is null or char_length(trim(caption)) between 1 and 200);

-- ============================================================
-- stories_feed: append media_type, video_url, caption. Column order
-- matches 0016_avatars.sql exactly, new columns appended after
-- author_avatar_url (the last column in the existing view).
-- ============================================================
create or replace view public.stories_feed
with (security_invoker = false)
as
select
  s.id,
  s.author_id,
  s.author_display_name,
  s.author_year_level,
  s.image_url,
  s.created_at,
  s.expires_at,
  (s.author_id = auth.uid()) as is_mine,
  exists (
    select 1 from public.story_views v where v.story_id = s.id and v.viewer_id = auth.uid()
  ) as viewed_by_me,
  s.author_avatar_url,
  s.media_type,
  s.video_url,
  s.caption
from public.stories s
where s.expires_at > now()
order by s.created_at asc;

grant select on public.stories_feed to authenticated;
