-- Wiring "Block" into the event menu (creator_id is exposed there,
-- unlike posts, so it's a safe, sensible place to offer it) means a
-- blocked person's other events need to disappear too, for the same
-- consistency reason posts/comments/stories already do. Reproduced in
-- full (only defined once, in 0050_event_media.sql) with one added
-- filter.
create or replace view public.events_feed as
select
  e.id,
  e.creator_id,
  pr.full_name as creator_display_name,
  pr.avatar_url as creator_avatar_url,
  e.title,
  e.description,
  e.photo_url,
  e.location,
  e.start_time,
  e.end_time,
  e.school,
  e.created_at,
  e.creator_id = auth.uid() as is_mine,
  (select count(*) from public.event_interest ei where ei.event_id = e.id) as interested_count,
  exists (select 1 from public.event_interest ei where ei.event_id = e.id and ei.user_id = auth.uid()) as interested_by_me,
  e.registration_url,
  coalesce(
    (
      select jsonb_agg(
        jsonb_build_object(
          'id', em.id,
          'media_url', em.media_url,
          'media_type', em.media_type,
          'thumbnail_url', em.thumbnail_url,
          'display_order', em.display_order
        ) order by em.display_order
      )
      from public.event_media em
      where em.event_id = e.id
    ),
    '[]'::jsonb
  ) as media,
  (select em.media_url from public.event_media em where em.event_id = e.id order by em.display_order limit 1) as primary_media_url,
  (select em.media_type from public.event_media em where em.event_id = e.id order by em.display_order limit 1) as primary_media_type,
  (select em.thumbnail_url from public.event_media em where em.event_id = e.id order by em.display_order limit 1) as primary_media_thumbnail_url
from public.events e
join public.profiles pr on pr.id = e.creator_id
where e.school = (select p.school from public.profiles p where p.id = auth.uid())
  and not public.is_blocked_either_way(e.creator_id)
order by e.start_time;
