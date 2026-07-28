-- Kuo: SECURITY FIX — update_post (0080) set is_anonymous, category,
-- and poll_options straight from client parameters, bypassing two
-- invariants the INSERT path enforces:
--
-- 1. "confession / anonymous_advice ⇒ always anonymous." The forcing
--    logic lives only in the BEFORE INSERT trigger
--    (set_post_author_snapshot, 0004/0016), which never runs on
--    UPDATE — so rpc('update_post', ..., new_is_anonymous := false,
--    new_category := 'confession') produced a NON-anonymous
--    confession, which 0004 explicitly claims "a hand-crafted API call
--    can't" do. That also flips post_likers_visible() (0008) on
--    existing posts, exposing the liker list of what was an anonymous
--    post a moment earlier.
-- 2. Poll integrity: nothing stopped an author rewriting poll_options
--    after votes were cast, silently re-pointing existing votes at
--    different labels.
--
-- This migration also closes the voice-note loophole on the same two
-- paths: audio on an "anonymous" post is the author's voice — about
-- as deanonymizing as media gets. The composer has never offered the
-- mic on anonymous posts (0035's gate is client-side only), so a raw
-- API call was the only way in; now the server strips it too, on both
-- INSERT and edit.
--
-- Run after 0087_conversation_participant_update_guard.sql.

create or replace function public.update_post(
  target_post_id uuid,
  new_content text,
  new_image_url text,
  new_is_anonymous boolean,
  new_category text,
  new_lost_or_found text,
  new_poll_options jsonb,
  new_audio_url text,
  new_audio_duration_seconds integer
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  effective_is_anonymous boolean;
begin
  if public.current_user_is_banned() then
    raise exception 'Banned accounts cannot edit posts';
  end if;

  -- Same forcing rule as the INSERT trigger: a confession can never
  -- become non-anonymous, no matter what the client sends.
  effective_is_anonymous := new_is_anonymous or new_category in ('confession', 'anonymous_advice');

  -- Votes already cast pin the options: editing content is fine,
  -- relabeling options under existing votes is not. Unchanged options
  -- (the normal "edit the caption" case) pass through.
  if exists (select 1 from public.poll_votes v where v.post_id = target_post_id)
    and new_poll_options is distinct from (select p.poll_options from public.posts p where p.id = target_post_id)
  then
    raise exception 'Poll options cannot be changed after votes have been cast';
  end if;

  update public.posts
  set
    content = new_content,
    image_url = new_image_url,
    is_anonymous = effective_is_anonymous,
    category = new_category,
    lost_or_found = new_lost_or_found,
    poll_options = new_poll_options,
    -- Your voice is your identity: anonymous posts carry no audio.
    audio_url = case when effective_is_anonymous then null else new_audio_url end,
    audio_duration_seconds = case when effective_is_anonymous then null else new_audio_duration_seconds end
  where id = target_post_id and author_id = auth.uid();

  if not found then
    raise exception 'Post not found or you are not the author';
  end if;
end;
$$;

revoke execute on function public.update_post(uuid, text, text, boolean, text, text, jsonb, text, integer) from public;
grant execute on function public.update_post(uuid, text, text, boolean, text, text, jsonb, text, integer) to authenticated;

-- The INSERT-side twin of the same two rules. Body is 0016's version
-- verbatim plus the audio strip; the category→anonymous forcing was
-- already here.
create or replace function public.set_post_author_snapshot()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  new.author_id := auth.uid();

  if new.category in ('confession', 'anonymous_advice') then
    new.is_anonymous := true;
  end if;

  -- Your voice is your identity: anonymous posts carry no audio. The
  -- composer never offers the mic on anonymous posts (0035), so this
  -- only fires for hand-crafted API calls.
  if new.is_anonymous then
    new.audio_url := null;
    new.audio_duration_seconds := null;
  end if;

  select full_name, year_level, school, avatar_url
    into new.author_display_name, new.author_year_level, new.author_school, new.author_avatar_url
    from public.profiles
    where id = auth.uid();
  return new;
end;
$$;
