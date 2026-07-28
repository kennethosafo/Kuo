-- Kuo: profile cover photo (the banner behind the avatar). Same
-- proven pattern as avatars — upload_token-keyed folder for RLS,
-- insert/select/update policies (select/update are what upsert
-- needs, per the 0020 fix), public bucket for reads. Not an
-- anonymity concern: a cover photo, like an avatar, is always shown
-- attached to your real identity on your own profile, never on an
-- anonymous post.
-- Run after 0020_fix_upsert_select_policies.sql.

alter table public.profiles add column cover_url text;

insert into storage.buckets (id, name, public)
values ('covers', 'covers', true)
on conflict (id) do nothing;

create policy "covers_insert_own" on storage.objects
  for insert with check (
    bucket_id = 'covers'
    and (storage.foldername(name))[1] = (
      select upload_token::text from public.profiles where id = auth.uid()
    )
  );

create policy "covers_select_own" on storage.objects
  for select using (
    bucket_id = 'covers'
    and (storage.foldername(name))[1] = (
      select upload_token::text from public.profiles where id = auth.uid()
    )
  );

create policy "covers_update_own" on storage.objects
  for update using (
    bucket_id = 'covers'
    and (storage.foldername(name))[1] = (
      select upload_token::text from public.profiles where id = auth.uid()
    )
  );

create policy "covers_delete_own" on storage.objects
  for delete using (
    bucket_id = 'covers'
    and (storage.foldername(name))[1] = (
      select upload_token::text from public.profiles where id = auth.uid()
    )
  );
