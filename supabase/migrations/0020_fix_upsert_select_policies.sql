-- Kuo: THE actual fix for the avatar upload RLS failures, found by
-- reproducing the exact request outside the app: the same upload to
-- the same path by the same user succeeds with a plain insert and
-- fails only with x-upsert — Supabase Storage's upsert flow needs
-- SELECT and UPDATE permission on storage.objects (it has to find the
-- existing object to replace), and no SELECT policy ever existed on
-- these buckets. Every prior "fix" (0013's owner column, 0017's
-- owner_id, 0018's upload_token folders) was chasing the wrong
-- variable: the ownership checks were fine — avatars is simply the
-- only code path that uses upsert:true, which is why only avatars
-- ever failed.
--
-- This migration:
--   1. reverts 0019's TEMPORARY open avatars insert policy back to
--      the proper upload_token-folder check, and
--   2. adds own-folder SELECT policies for all three buckets, which
--      is what upsert actually needed all along. (Public reads via
--      the public bucket URL are unaffected either way — these
--      SELECT policies only govern authenticated API access like the
--      upsert existence check.)
-- Run after 0019_diagnostic_avatars_open_insert.sql.

drop policy if exists "avatars_insert_own" on storage.objects;

create policy "avatars_insert_own" on storage.objects
  for insert with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (
      select upload_token::text from public.profiles where id = auth.uid()
    )
  );

drop policy if exists "avatars_select_own" on storage.objects;
drop policy if exists "post_images_select_own" on storage.objects;
drop policy if exists "story_images_select_own" on storage.objects;

create policy "avatars_select_own" on storage.objects
  for select using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (
      select upload_token::text from public.profiles where id = auth.uid()
    )
  );

create policy "post_images_select_own" on storage.objects
  for select using (
    bucket_id = 'post-images'
    and (storage.foldername(name))[1] = (
      select upload_token::text from public.profiles where id = auth.uid()
    )
  );

create policy "story_images_select_own" on storage.objects
  for select using (
    bucket_id = 'story-images'
    and (storage.foldername(name))[1] = (
      select upload_token::text from public.profiles where id = auth.uid()
    )
  );
