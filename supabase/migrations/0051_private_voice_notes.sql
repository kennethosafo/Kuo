-- Kuo: SECURITY FIX — voice-notes was a fully public storage bucket.
-- Public buckets serve bytes to anyone with the URL, no auth check at
-- all, once the URL is known — the bucket's own RLS policies
-- (voice_notes_select_own etc.) never actually gated playback, only
-- the SDK-level API path the app doesn't even use for reading (it
-- reads via the public URL directly). A DM or Kuo chat voice note is
-- private conversational content; unlike text messages (RLS-gated) or
-- view-once chat-media (private bucket + signed URLs), it had no real
-- access control — anyone who ever obtained the URL (a log, a shared
-- screenshot, a compromised device) could listen to it forever, with
-- no way to revoke access.
--
-- Fix mirrors chat_media_can_view's exact shape (0028_chat_media.sql):
-- a private bucket, a can_view function that looks the path up in
-- whichever table actually has it, and the client resolving a signed
-- URL at playback time instead of storing/using a public URL.
--
-- One real difference from chat-media: voice notes exist in FOUR
-- tables, not two, and two of them (posts/comments) aren't
-- conversation-scoped at all — a voice attachment on a post/comment is
-- just as visible as the post/comment's text content already is via
-- feed_posts/comments_feed (any authenticated user), so those two
-- branches only need to confirm the requester is signed in, not check
-- membership. Also, unlike chat-media (which always stored bucket-
-- relative paths from day one, since it was private from day one),
-- voice-notes' audio_url column has always stored a full PUBLIC url —
-- existing rows need a one-time backfill down to bare paths so the
-- lookup below can match them by path, same shape client code will
-- use for every new row from here on.
--
-- Run after 0050_event_media.sql.

-- ============================================================
-- 1. Backfill: every existing audio_url gets rewritten from a full
-- public url down to its bucket-relative path.
-- ============================================================
update public.messages
set audio_url = regexp_replace(audio_url, '^.*/storage/v1/object/public/voice-notes/', '')
where audio_url like '%/storage/v1/object/public/voice-notes/%';

-- kuo_messages has a guard trigger (0041) that blocks changing
-- anything but pinned_at/pinned_by — correct for normal app writes,
-- but it also blocks this one-time backfill, so it's disabled for
-- just this statement and immediately re-enabled.
alter table public.kuo_messages disable trigger trg_guard_kuo_message_pin_only_update;

update public.kuo_messages
set audio_url = regexp_replace(audio_url, '^.*/storage/v1/object/public/voice-notes/', '')
where audio_url like '%/storage/v1/object/public/voice-notes/%';

alter table public.kuo_messages enable trigger trg_guard_kuo_message_pin_only_update;

update public.posts
set audio_url = regexp_replace(audio_url, '^.*/storage/v1/object/public/voice-notes/', '')
where audio_url like '%/storage/v1/object/public/voice-notes/%';

update public.comments
set audio_url = regexp_replace(audio_url, '^.*/storage/v1/object/public/voice-notes/', '')
where audio_url like '%/storage/v1/object/public/voice-notes/%';

-- ============================================================
-- 2. voice_note_can_view — the single gate the private bucket's
-- SELECT policy defers to. A path only ever belongs to one of the
-- four tables (disjoint upload_token-prefixed folders), so this just
-- checks each in turn. SECURITY DEFINER so it can read across all
-- four regardless of the caller's own row-level access, same
-- reasoning as chat_media_can_view.
-- ============================================================
create or replace function public.voice_note_can_view(path text, requester uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  dm_conversation uuid;
  kuo_community uuid;
begin
  if requester is null then
    return false;
  end if;

  select conversation_id into dm_conversation from public.messages where audio_url = path;
  if found then
    return exists (
      select 1 from public.conversation_participants cp
      where cp.conversation_id = dm_conversation and cp.user_id = requester
    );
  end if;

  select community_id into kuo_community from public.kuo_messages where audio_url = path;
  if found then
    return exists (
      select 1 from public.community_members cm
      where cm.community_id = kuo_community and cm.user_id = requester
    );
  end if;

  -- A voice attachment on a post or comment is exactly as visible as
  -- the post/comment's own text content already is (any authenticated
  -- user, via feed_posts/comments_feed) — no extra membership check.
  if exists (select 1 from public.posts where audio_url = path) then
    return true;
  end if;

  if exists (select 1 from public.comments where audio_url = path) then
    return true;
  end if;

  return false;
end;
$$;

grant execute on function public.voice_note_can_view(text, uuid) to authenticated;

-- ============================================================
-- 3. voice-notes bucket: flip private, replace the upload_token-based
-- SELECT policy (never actually gated real playback, since the app
-- read via public URL) with the real one. Insert/delete stay
-- upload_token-keyed — those govern who can create/remove a file,
-- an unrelated question from who can view one.
-- ============================================================
update storage.buckets set public = false where id = 'voice-notes';

drop policy if exists "voice_notes_select_own" on storage.objects;
drop policy if exists "voice_notes_select_authorized" on storage.objects;
create policy "voice_notes_select_authorized" on storage.objects
  for select using (
    bucket_id = 'voice-notes' and public.voice_note_can_view(name, auth.uid())
  );
