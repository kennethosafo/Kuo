-- Kuo: public_event_shares — the first genuinely public (anon-role
-- readable) data path in this app. Every other view in this codebase
-- grants select to `authenticated` only; the share page renders for
-- people who have never opened Kuo and aren't signed in at all, so it
-- has to read as the Postgres `anon` role instead.
--
-- Deliberately minimal: only the fields the confirmed share-page
-- layout actually shows (title, description, photo, location,
-- start/end time, interested count). creator identity, school, and
-- registration_url are NOT included — the layout doesn't call for
-- them, and there's no reason for a fully public, unauthenticated
-- page to expose more than it needs, even though none of this is
-- sensitive the way anonymous-Kasa identity is.
--
-- No time filter — a share link for an event that already happened
-- should still render (like any social permalink), not 404 once it's
-- over. A deleted event's id simply returns no row, which the page
-- treats as "not found".
--
-- Run after 0047_discover.sql.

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
  (select count(*) from public.event_interest ei where ei.event_id = e.id) as interested_count
from public.events e;

grant select on public.public_event_shares to anon;
