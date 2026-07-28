-- Kuo: fix front-camera Stories appearing flipped after posting.
--
-- Root cause: the front camera's live viewfinder is mirrored (so it
-- behaves like a mirror while framing a shot — every phone camera
-- does this), but expo-camera saves the actual photo/video in its
-- true, un-mirrored orientation. The result: what you saw while
-- shooting doesn't match what gets posted. The standard fix (used by
-- Instagram/Snapchat/etc.) is to mirror the SAVED front-camera media
-- to match the viewfinder, not leave it "sensor-accurate" — a
-- selfie is expected to match what you saw, not what a stranger
-- looking at your face would see.
--
-- This is applied at RENDER time (a transform on the Image/VideoView),
-- not by re-encoding the file — so this migration only needs to
-- record which stories were shot front-facing.
--
-- Run after 0045_voice_channels.sql.

alter table public.stories add column if not exists is_front_camera boolean not null default false;

-- ============================================================
-- stories_feed: append is_front_camera. Column order matches
-- 0044_stories_video.sql exactly, new column appended after caption
-- (the last column in the existing view).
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
  s.caption,
  s.is_front_camera
from public.stories s
where s.expires_at > now()
order by s.created_at asc;

grant select on public.stories_feed to authenticated;
