-- Kuo: the owner/owner_id-based storage policies (0013, 0016, 0017)
-- still reject every upload with "new row violates row level security
-- policy" in this project, even after checking both columns — neither
-- is being populated the way assumed, and there's no way to inspect
-- that from here to be sure which is actually wrong. Reverting to the
-- folder-based ownership check instead, since that's the one pattern
-- already proven to work in this exact project (post-images used it
-- successfully from 0001_init.sql through 0012, before 0013 touched
-- it) — but keyed on a random per-profile token instead of the real
-- user_id, so the anonymity fix from 0013 (no real identity sitting
-- in a public image URL) still holds.
-- Run after 0017_fix_storage_owner_check.sql.

alter table public.profiles add column upload_token uuid not null default gen_random_uuid();

-- Never exposed to any other user: profiles_select_own already
-- restricts direct reads to your own row, and none of the views that
-- expose *other* people's profile data (profiles_search,
-- get_post_likers, stories_feed, conversations_with_preview) select
-- this column. It's purely an internal storage-path handle, not an
-- identity claim, so no snapshot/trigger protection is needed the way
-- author_id has — worst case if a client tampered with their own
-- token is that they orphan their own old files, harmless to anyone
-- else.

drop policy if exists "post_images_insert_own" on storage.objects;
drop policy if exists "post_images_delete_own" on storage.objects;

create policy "post_images_insert_own" on storage.objects
  for insert with check (
    bucket_id = 'post-images'
    and (storage.foldername(name))[1] = (
      select upload_token::text from public.profiles where id = auth.uid()
    )
  );

create policy "post_images_delete_own" on storage.objects
  for delete using (
    bucket_id = 'post-images'
    and (storage.foldername(name))[1] = (
      select upload_token::text from public.profiles where id = auth.uid()
    )
  );

drop policy if exists "story_images_insert_own" on storage.objects;
drop policy if exists "story_images_delete_own" on storage.objects;

create policy "story_images_insert_own" on storage.objects
  for insert with check (
    bucket_id = 'story-images'
    and (storage.foldername(name))[1] = (
      select upload_token::text from public.profiles where id = auth.uid()
    )
  );

create policy "story_images_delete_own" on storage.objects
  for delete using (
    bucket_id = 'story-images'
    and (storage.foldername(name))[1] = (
      select upload_token::text from public.profiles where id = auth.uid()
    )
  );

drop policy if exists "avatars_insert_own" on storage.objects;
drop policy if exists "avatars_update_own" on storage.objects;
drop policy if exists "avatars_delete_own" on storage.objects;

create policy "avatars_insert_own" on storage.objects
  for insert with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (
      select upload_token::text from public.profiles where id = auth.uid()
    )
  );

create policy "avatars_update_own" on storage.objects
  for update using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (
      select upload_token::text from public.profiles where id = auth.uid()
    )
  );

create policy "avatars_delete_own" on storage.objects
  for delete using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (
      select upload_token::text from public.profiles where id = auth.uid()
    )
  );
