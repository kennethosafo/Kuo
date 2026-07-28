-- Kuo: fix event creation failing with "new row violates row-level
-- security policy for table events".
--
-- Root cause: createEventRequest does .insert(...).select('id'),
-- which PostgREST executes as INSERT ... RETURNING — and RETURNING
-- rows are checked against SELECT policies. 0030 gave events no
-- SELECT policy at all (copying posts' read-only-through-the-view
-- posture), so the freshly inserted row was invisible to its own
-- creator and Postgres surfaced that as an RLS violation on the
-- insert itself. posts never hit this because compose inserts WITHOUT
-- .select(); communities didn't because its raw table has a SELECT
-- policy.
--
-- Fix: a creator-only SELECT policy. Deliberately NOT school-wide —
-- school-scoped discovery stays exclusively in events_feed; this only
-- makes your own rows visible to you, which is also what RETURNING
-- needs. No redaction concern (events are never anonymous).
-- Run after 0030_events.sql.

drop policy if exists "events_select_own" on public.events;
create policy "events_select_own" on public.events
  for select using (creator_id = auth.uid());
