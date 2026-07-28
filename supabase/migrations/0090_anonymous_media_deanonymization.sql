-- Kuo: SECURITY FIX — anonymous posts were deanonymizable by
-- correlating media URLs.
--
-- profiles.upload_token (0018) was designed as "never exposed to any
-- other user", but that only held for direct reads: avatar/cover URLs
-- are <token>/avatar.jpg in a public bucket and get snapshotted onto
-- every NON-anonymous post/comment/story, so anyone can learn any
-- user's token from their avatar URL. Meanwhile feed_posts passes
-- image_url/audio_url through unredacted for anonymous posts (only
-- name/avatar/school are case-when-redacted), and those paths were
-- <token>/... too. Scrape an avatar once → match the folder prefix of
-- an anonymous confession's photo → author identified. Anonymity was
-- cosmetic for any anonymous post with media attached.
--
-- Fix (client + this policy together): media for anonymous posts is
-- uploaded to an 'anon/' folder that carries no per-user identifier
-- (src/lib/storage-path.ts anonymousUploadPath, used by compose when
-- effectiveIsAnonymous). The server side of that is this INSERT
-- policy — the own-folder policies (0018) would otherwise reject the
-- anon path. Voice notes need no anon path: 0088 now strips audio
-- from anonymous posts entirely (your voice is your identity).
--
-- Deliberately INSERT-only: no DELETE/UPDATE on the anon folder.
-- Ownership can't be verified there (that's the point of it), and the
-- app's post-delete flow has never deleted storage objects anyway —
-- worst case is orphaned files, same as today.
--
-- Known limitation: anonymous posts created BEFORE this change keep
-- their token-prefixed URLs; this only stops the leak going forward.
-- Run after 0089_delete_post_unlike_delete_event_rpcs.sql.

create policy "post_images_insert_anon_folder" on storage.objects
  for insert with check (
    bucket_id = 'post-images'
    and (storage.foldername(name))[1] = 'anon'
  );
