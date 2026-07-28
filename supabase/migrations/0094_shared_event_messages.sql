-- "Share to DM" for events, mirroring 0081_shared_post_messages.sql
-- exactly: event sharing previously only existed as a formatted text
-- blob through the native OS share sheet (formatEventShareText,
-- unaffected — still how sharing to other apps works). This adds a
-- real reference so the chat bubble can render an actual tappable
-- preview of the shared event instead.
--
-- on delete set null (not cascade), same posture as 0081: if the
-- shared event is later deleted, the message itself should survive —
-- the bubble just falls back to "this event is no longer available"
-- client-side. The fallback content ('Shared an event') sitting on
-- the row is what keeps that set-null update from tripping
-- messages_content_or_media_check, same as shared posts.
--
-- No extra RLS validation on the value itself (e.g. checking the
-- sender could currently see that event) — messages_insert_participant
-- already covers who can write into this conversation at all, and the
-- real enforcement for what a shared event's preview reveals happens
-- at READ time: each viewer fetches the preview through their own
-- events_feed (blocks still apply, same as everywhere else it's read).
-- events_feed deliberately shows ALL schools' upcoming events since
-- 0032_events_discovery.sql dropped 0030's own-school restriction —
-- inter-school events are a supported product case — so a cross-school
-- recipient sees the full preview; the "no longer available" fallback
-- only fires on actual deletion (or a block).
--
-- No kuo_messages changes — DMs only, same as 0081.
alter table public.messages add column shared_event_id uuid references public.events (id) on delete set null;

-- messages_content_or_media_check (0034, last amended by 0082)
-- enumerates the ways a message can be non-empty; the new reference
-- gets its own clause for symmetry with shared_post_id. In practice
-- the client always sends fallback content too (see header), so the
-- content clause is what actually carries these messages.
alter table public.messages drop constraint messages_content_or_media_check;
alter table public.messages add constraint messages_content_or_media_check
  check (
    (content is not null and char_length(trim(content)) between 1 and 1000)
    or media_path is not null
    or audio_url is not null
    or shared_post_id is not null
    or shared_event_id is not null
  );
