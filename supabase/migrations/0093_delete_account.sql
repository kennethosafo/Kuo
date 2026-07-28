-- Kuo: self-service account deletion (Apple App Store guideline
-- 5.1.1(v) — any app that offers account creation must also offer
-- in-app account deletion, or it's an automatic rejection).
--
-- The function takes NO user-id parameter on purpose: the target is
-- derived from auth.uid() and only ever auth.uid(), so there is no
-- argument a caller could tamper with to delete someone else. It runs
-- SECURITY DEFINER (owned by postgres) because deleting from
-- auth.users is something no client role can — or should — do
-- directly; postgres-owned functions bypass RLS on the public tables
-- too, so the caller's own SELECT-visibility gaps (the same class of
-- bug fixed for stories in 0084, posts in 0080) can't turn this into
-- a silent no-op either.
--
-- Data removal has three layers:
--   1. auth.users row for the caller — public.profiles FKs to it
--      `on delete cascade` (0001), and every user-owned table in turn
--      FKs to profiles `on delete cascade` (posts, comments, likes,
--      messages, stories, events, reports, blocks, ...). The handful
--      of `on delete set null` references (communities.created_by,
--      kuo_channels.created_by, kuo_messages.pinned_by, moderation
--      actor_id) intentionally survive as anonymous references, same
--      as they already do for any other departed member.
--   2. Upload_token-keyed storage folders — post-images, story-images,
--      avatars, covers, voice-notes and event-images all live under
--      <upload_token>/... (0018 and followers). The token is read from
--      the caller's profile BEFORE the cascade in step 3 can take the
--      profile row away. Anonymous-post media in the identity-free
--      'anon/' folder (0090) can't be attributed back to anyone —
--      that's the point of it — so it's left in place, same orphaned-
--      file tradeoff the app already accepts for post deletion.
--   3. chat-media is folder-keyed by conversation_id/community_id, not
--      by user (0028), so the caller's uploads are found via the
--      media_path columns on their own messages/kuo_messages instead.
-- community-icons is deliberately NOT touched: those belong to the
-- community, not the departing user, and other members still see them.
-- Run after 0092.

create function public.delete_account()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  caller uuid;
  caller_upload_token uuid;
begin
  caller := auth.uid();
  if caller is null then
    raise exception 'Not authenticated';
  end if;

  -- Read the storage handle before the auth.users delete below
  -- cascades the profile row away.
  select upload_token into caller_upload_token
  from public.profiles
  where id = caller;

  -- storage.objects' protect_delete trigger rejects direct SQL
  -- deletes unless this GUC is set — it's the same escape hatch the
  -- Storage API server itself uses when it deletes rows
  -- transaction-locally (true = local to this transaction).
  perform set_config('storage.allow_delete_query', 'true', true);

  -- Every upload_token-keyed bucket (0018's folder convention, reused
  -- by 0021 covers, 0030 event-images, 0034 voice-notes).
  if caller_upload_token is not null then
    delete from storage.objects
    where bucket_id in ('post-images', 'story-images', 'avatars', 'covers', 'voice-notes', 'event-images')
      and (storage.foldername(name))[1] = caller_upload_token::text;
  end if;

  -- chat-media paths carry no user identifier (0028), so match them
  -- through the caller's own message rows instead.
  delete from storage.objects
  where bucket_id = 'chat-media'
    and (
      name in (select media_path from public.messages where sender_id = caller and media_path is not null)
      or name in (select media_path from public.kuo_messages where sender_id = caller and media_path is not null)
    );

  -- profiles cascades from here, and everything FK'd to profiles
  -- cascades from there (see the header comment).
  delete from auth.users where id = caller;
end;
$$;

revoke all on function public.delete_account() from public;
grant execute on function public.delete_account() to authenticated;
