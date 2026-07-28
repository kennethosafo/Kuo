-- Kuo: Events discovery expansion.
--
-- 1. school becomes a genuine creation field, picked by the creator
-- from the same SchoolPicker used at signup, instead of being
-- server-snapshotted from their own profile. This is an explicit,
-- accepted trust change (an event can now be tagged under a school
-- the creator isn't part of, e.g. a real inter-school event) — low
-- stakes since school is just a discovery/filter label here, not an
-- identity or permission boundary the way author_id snapshots are
-- elsewhere in this app.
--
-- 2. events_feed drops its "only your own school" restriction —
-- Discovery now shows every school's upcoming events; the "For You"
-- (own-school) view is a client-side filter over the same
-- unrestricted feed, not a second view.
--
-- 3. registration_url — optional ticket/signup link.
--
-- Run after 0031_fix_events_insert_returning.sql.
-- Idempotent throughout so it can be safely re-run after a partial
-- failure (see 0027/0028's postmortems).

alter table public.events add column if not exists registration_url text;

alter table public.events drop constraint if exists events_school_check;
alter table public.events add constraint events_school_check
  check (char_length(trim(school)) between 1 and 120);

-- school is no longer trigger-derived — only creator_id still is.
create or replace function public.set_event_creator()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  new.creator_id := auth.uid();
  return new;
end;
$$;

-- events_select_own (0031) is untouched — still needed for
-- INSERT...RETURNING to see its own freshly-created row regardless of
-- this view's own restrictions.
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
  e.registration_url
from public.events e
join public.profiles pr on pr.id = e.creator_id
order by e.start_time asc;

grant select on public.events_feed to authenticated;
