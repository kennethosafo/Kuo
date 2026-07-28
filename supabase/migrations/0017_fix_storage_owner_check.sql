-- Kuo: fix "new row violates row level security policy" on every
-- storage upload (post-images, story-images, avatars) — the
-- owner-based policies from 0013/0016 checked only the legacy
-- `owner` (uuid) column. Supabase Storage has since moved to
-- `owner_id` (text) as the column it actively populates on newer
-- projects; `owner` can be left null there, which silently fails
-- `owner = auth.uid()` and RLS rejects the insert. Checking both
-- covers either schema version without needing to know which one
-- this project is actually on.
-- Run after 0016_avatars.sql.

drop policy if exists "post_images_insert_own" on storage.objects;
drop policy if exists "post_images_delete_own" on storage.objects;

create policy "post_images_insert_own" on storage.objects
  for insert with check (
    bucket_id = 'post-images'
    and (owner = auth.uid() or owner_id = auth.uid()::text)
  );

create policy "post_images_delete_own" on storage.objects
  for delete using (
    bucket_id = 'post-images'
    and (owner = auth.uid() or owner_id = auth.uid()::text)
  );

drop policy if exists "story_images_insert_own" on storage.objects;
drop policy if exists "story_images_delete_own" on storage.objects;

create policy "story_images_insert_own" on storage.objects
  for insert with check (
    bucket_id = 'story-images'
    and (owner = auth.uid() or owner_id = auth.uid()::text)
  );

create policy "story_images_delete_own" on storage.objects
  for delete using (
    bucket_id = 'story-images'
    and (owner = auth.uid() or owner_id = auth.uid()::text)
  );

drop policy if exists "avatars_insert_own" on storage.objects;
drop policy if exists "avatars_update_own" on storage.objects;
drop policy if exists "avatars_delete_own" on storage.objects;

create policy "avatars_insert_own" on storage.objects
  for insert with check (
    bucket_id = 'avatars'
    and (owner = auth.uid() or owner_id = auth.uid()::text)
  );

create policy "avatars_update_own" on storage.objects
  for update using (
    bucket_id = 'avatars'
    and (owner = auth.uid() or owner_id = auth.uid()::text)
  );

create policy "avatars_delete_own" on storage.objects
  for delete using (
    bucket_id = 'avatars'
    and (owner = auth.uid() or owner_id = auth.uid()::text)
  );
