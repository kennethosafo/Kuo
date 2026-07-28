-- Kuo: fix a real anonymity leak found in a security review — post
-- images were uploaded to `<uploader's raw user_id>/<timestamp>.<ext>`
-- in a fully public bucket, so an anonymous post's image_url
-- permanently embedded the real poster's user_id in the URL, in
-- plaintext, forever. feed_posts redacts author_display_name/
-- author_year_level/school for anonymous posts, but image_url can't
-- be redacted the same way — it has to reach the client to render the
-- image — so the fix has to be upstream, in how the file is named.
--
-- The user_id-as-folder-name was there to let the storage RLS
-- policies check "you can only touch your own files" via
-- (storage.foldername(name))[1] = auth.uid()::text. But Supabase
-- Storage already auto-populates storage.objects.owner with the
-- uploader's auth.uid() on every upload, independent of the path —
-- switching the policies to check that column instead means the path
-- itself no longer needs to contain any identity information at all.
-- Run after 0012_fix_community_members_select.sql.

-- "if exists" throughout so this is safe to re-run regardless of
-- whether it's a first run (old folder-based policies still present)
-- or a repeat run (already renamed to the *_own policies below).
drop policy if exists "post_images_insert_own_folder" on storage.objects;
drop policy if exists "post_images_delete_own_folder" on storage.objects;
drop policy if exists "post_images_insert_own" on storage.objects;
drop policy if exists "post_images_delete_own" on storage.objects;

create policy "post_images_insert_own" on storage.objects
  for insert with check (bucket_id = 'post-images' and owner = auth.uid());

create policy "post_images_delete_own" on storage.objects
  for delete using (bucket_id = 'post-images' and owner = auth.uid());

drop policy if exists "story_images_insert_own_folder" on storage.objects;
drop policy if exists "story_images_delete_own_folder" on storage.objects;
drop policy if exists "story_images_insert_own" on storage.objects;
drop policy if exists "story_images_delete_own" on storage.objects;

create policy "story_images_insert_own" on storage.objects
  for insert with check (bucket_id = 'story-images' and owner = auth.uid());

create policy "story_images_delete_own" on storage.objects
  for delete using (bucket_id = 'story-images' and owner = auth.uid());
