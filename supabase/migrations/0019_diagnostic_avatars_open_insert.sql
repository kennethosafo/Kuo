-- TEMPORARY DIAGNOSTIC — DO NOT LEAVE THIS IN PLACE.
--
-- Every check so far (policy SQL via pg_policies, profiles data,
-- client-computed path, session/getUser()/profile id all matching)
-- has come back correct, yet the same upload still fails RLS. This
-- drops the ownership check entirely for avatars INSERT — any
-- authenticated user could upload anywhere in the bucket while this
-- is active — purely to isolate whether auth.uid() resolves at all
-- during the actual storage upload request. If this succeeds, the
-- problem is that the request isn't carrying resolvable auth context
-- through to Postgres, not the policy logic itself. If it still
-- fails, the problem is something else entirely (not auth-related).
-- Run after 0018_upload_token_storage_policies.sql. REVERT ASAP.

drop policy if exists "avatars_insert_own" on storage.objects;

create policy "avatars_insert_own" on storage.objects
  for insert with check (bucket_id = 'avatars');
