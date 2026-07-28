-- Coverage for 0090_anonymous_media_deanonymization.sql: media for
-- anonymous posts uploads to the identity-free 'anon/' folder (your
-- upload_token is learnable from your public avatar URL, so a
-- token-prefixed photo on an anonymous post named its author). This
-- pins the storage policy triangle: own folder works, 'anon' works,
-- someone else's folder doesn't. First storage.objects coverage in
-- the suite — the README's "test every privileged path" rule applied
-- to a bucket.
begin;
select plan(3);

insert into auth.users (id) values
  ('99280000-0000-0000-0000-000000000001'),
  ('99280000-0000-0000-0000-000000000002');
insert into public.profiles (id, full_name, year_level, school, is_official, upload_token)
values
  ('99280000-0000-0000-0000-000000000001', 'User One', 'Year 1', 'Test University', false, 'aa280000-0000-0000-0000-000000000001'),
  ('99280000-0000-0000-0000-000000000002', 'User Two', 'Year 1', 'Test University', false, 'aa280000-0000-0000-0000-000000000002');

select set_config('request.jwt.claim.role', 'authenticated', true);
select set_config('request.jwt.claim.sub', '99280000-0000-0000-0000-000000000001', true);
set local role authenticated;

select lives_ok(
  $$insert into storage.objects (bucket_id, name)
    values ('post-images', 'aa280000-0000-0000-0000-000000000001/own-folder.jpg')$$,
  'uploading to your own upload_token folder still works'
);

select lives_ok(
  $$insert into storage.objects (bucket_id, name)
    values ('post-images', 'anon/anonymous-post-photo.jpg')$$,
  'uploading anonymous-post media to the identity-free anon folder works'
);

select throws_matching(
  $$insert into storage.objects (bucket_id, name)
    values ('post-images', 'aa280000-0000-0000-0000-000000000002/someone-elses.jpg')$$,
  'row-level security',
  'uploading to another user''s folder is still rejected'
);
reset role;

select * from finish();
rollback;
