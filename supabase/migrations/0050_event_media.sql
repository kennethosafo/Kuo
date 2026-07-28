-- Kuo: event_media — multiple images/videos per event, carousel-style
-- (Instagram carousel / Facebook & Eventbrite event galleries).
--
-- events.photo_url is kept exactly as-is (nothing drops or rewrites
-- it) for true backward compatibility, AND every event that already
-- has one gets it backfilled into event_media as item 0 below. Doing
-- both rather than picking one: keeping the column means zero risk to
-- anything unforeseen still reading it directly, while the backfill
-- means the NEW display layer (cards, carousel, share page) can read
-- from event_media exclusively as its one source of truth instead of
-- every consumer needing its own "check event_media, else fall back
-- to photo_url" branch. New events created after this migration only
-- ever write to event_media — photo_url on new rows stays null.
--
-- Cap of 10 items per event, matching Instagram's own carousel limit
-- exactly (the explicit reference pattern for this feature) —
-- enforced server-side via trigger, not just left to client-side
-- validation, same "never trust the client" posture as everything
-- else in this project.
--
-- Run after 0049_lock_down_anon_access.sql.

-- ============================================================
-- 1. event_media
-- ============================================================
create table if not exists public.event_media (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events (id) on delete cascade,
  media_url text not null,
  media_type text not null check (media_type in ('image', 'video')),
  thumbnail_url text,
  display_order int not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists event_media_event_id_idx on public.event_media (event_id, display_order);

alter table public.event_media enable row level security;

-- No SELECT policy — same "only readable through a view" posture as
-- events itself (events_feed/public_event_shares, both
-- security_invoker=false, bypass this for reads).
drop policy if exists "event_media_insert_own" on public.event_media;
create policy "event_media_insert_own" on public.event_media
  for insert with check (
    exists (select 1 from public.events e where e.id = event_id and e.creator_id = auth.uid())
  );

drop policy if exists "event_media_delete_own" on public.event_media;
create policy "event_media_delete_own" on public.event_media
  for delete using (
    exists (select 1 from public.events e where e.id = event_id and e.creator_id = auth.uid())
  );

create or replace function public.enforce_event_media_limit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if (select count(*) from public.event_media where event_id = new.event_id) >= 10 then
    raise exception 'An event can have at most 10 media items';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_enforce_event_media_limit on public.event_media;
create trigger trg_enforce_event_media_limit
  before insert on public.event_media
  for each row execute function public.enforce_event_media_limit();

-- ============================================================
-- 2. Backfill: every existing event with a photo_url gets it copied
-- into event_media as item 0. Idempotent (the not-exists guard skips
-- events that already have media rows, safe to re-run).
-- ============================================================
insert into public.event_media (event_id, media_url, media_type, display_order)
select e.id, e.photo_url, 'image', 0
from public.events e
where e.photo_url is not null
  and not exists (select 1 from public.event_media em where em.event_id = e.id);

-- ============================================================
-- 3. events_feed: append the full ordered media array (for the
-- detail screen's carousel) plus primary_media_* scalars (for cards/
-- highlight strip, which only ever show the first item — no need to
-- unpack the jsonb array just to render a card). Column order matches
-- 0032_events_discovery.sql exactly, new columns appended after
-- registration_url (the last existing column).
-- ============================================================
create or replace view public.events_feed
with (security_invoker = false)
as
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
  (e.creator_id = auth.uid()) as is_mine,
  (select count(*) from public.event_interest ei where ei.event_id = e.id) as interested_count,
  exists (
    select 1 from public.event_interest ei where ei.event_id = e.id and ei.user_id = auth.uid()
  ) as interested_by_me,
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
        )
        order by em.display_order
      )
      from public.event_media em
      where em.event_id = e.id
    ),
    '[]'::jsonb
  ) as media,
  (
    select em.media_url from public.event_media em
    where em.event_id = e.id order by em.display_order limit 1
  ) as primary_media_url,
  (
    select em.media_type from public.event_media em
    where em.event_id = e.id order by em.display_order limit 1
  ) as primary_media_type,
  (
    select em.thumbnail_url from public.event_media em
    where em.event_id = e.id order by em.display_order limit 1
  ) as primary_media_thumbnail_url
from public.events e
join public.profiles pr on pr.id = e.creator_id
where e.school = (select p.school from public.profiles p where p.id = auth.uid())
order by e.start_time asc;

grant select on public.events_feed to authenticated;

-- ============================================================
-- 4. public_event_shares (0048): append primary_media_* — the public
-- share page shows the primary item as its banner (thumbnail for
-- video, direct url for image), same "cards show one item, never a
-- mini-carousel" rule as everywhere else. No full media array here —
-- the share page was never meant to duplicate the in-app carousel,
-- only tease the event. Column order matches 0048_public_event_shares.sql
-- exactly, new columns appended after interested_count.
-- ============================================================
create or replace view public.public_event_shares
with (security_invoker = false)
as
select
  e.id,
  e.title,
  e.description,
  e.photo_url,
  e.location,
  e.start_time,
  e.end_time,
  (select count(*) from public.event_interest ei where ei.event_id = e.id) as interested_count,
  (
    select em.media_url from public.event_media em
    where em.event_id = e.id order by em.display_order limit 1
  ) as primary_media_url,
  (
    select em.media_type from public.event_media em
    where em.event_id = e.id order by em.display_order limit 1
  ) as primary_media_type,
  (
    select em.thumbnail_url from public.event_media em
    where em.event_id = e.id order by em.display_order limit 1
  ) as primary_media_thumbnail_url
from public.events e;

grant select on public.public_event_shares to anon;

-- ============================================================
-- 5. event-images storage bucket: reused as-is for video files too
-- (its policies key on bucket_id + upload_token folder only, never on
-- content type, so no policy changes are needed — same reasoning
-- Stories used to reuse story-images for video).
-- ============================================================
