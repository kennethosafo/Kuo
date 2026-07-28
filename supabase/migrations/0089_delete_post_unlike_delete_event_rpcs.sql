-- Kuo: SECURITY/CORRECTNESS FIX — delete_post / unlike_post /
-- delete_event RPCs, closing the same silent-no-op DELETE gap already
-- fixed for stories (0084), community_members (0072), and post edits
-- (0080).
--
-- posts, likes, and events all have *no SELECT policy* on the raw
-- table (deliberate for posts/likes: reads go through feed_posts so
-- anonymous authorship and liker lists stay unscrapeable; events read
-- through events_feed). Postgres requires a DELETE target to also
-- satisfy SELECT visibility, so the client's own
--   supabase.from('posts').delete()   (5 call sites)
--   supabase.from('likes').delete()   (every un-like)
--   supabase.from('events').delete()  (event cancellation)
-- "succeed" while affecting 0 rows — the UI optimistically hides the
-- content and it reappears on the next refetch. Un-liking has been
-- silently broken for every user; deleting your own post or event too.
--
-- Fix follows the project's established pattern exactly: SECURITY
-- DEFINER RPCs that do the ownership check themselves, since definer
-- execution isn't subject to the caller's SELECT visibility. The old
-- DELETE policies stay (harmless, and still the only RLS write path).
--
-- Run after 0088_update_post_invariants.sql.

create function public.delete_post(target_post_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from public.posts
  where id = target_post_id and author_id = auth.uid();

  if not found then
    raise exception 'Post not found or you are not the author';
  end if;
end;
$$;

revoke all on function public.delete_post(uuid) from public;
grant execute on function public.delete_post(uuid) to authenticated;

-- Idempotent on purpose, unlike delete_post/delete_event: un-liking a
-- post you never liked is a no-op, not an error — the client fires
-- this optimistically on every toggle and races are normal.
create function public.unlike_post(target_post_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from public.likes
  where post_id = target_post_id and user_id = auth.uid();
end;
$$;

revoke all on function public.unlike_post(uuid) from public;
grant execute on function public.unlike_post(uuid) to authenticated;

create function public.delete_event(target_event_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from public.events
  where id = target_event_id and creator_id = auth.uid();

  if not found then
    raise exception 'Event not found or you are not the creator';
  end if;
end;
$$;

revoke all on function public.delete_event(uuid) from public;
grant execute on function public.delete_event(uuid) to authenticated;
