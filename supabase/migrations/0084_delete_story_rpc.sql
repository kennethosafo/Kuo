-- ============================================================
-- stories has no SELECT policy on the raw table (reads only ever go
-- through stories_feed — see 0010_stories.sql's own comment on this).
-- Postgres requires a row to also satisfy a table's SELECT policy for
-- an UPDATE/DELETE to actually affect it, not just the UPDATE/DELETE
-- policy's own USING clause — the exact same gap already hit (and
-- fixed the same way) for community_members (0072) and posts (0080).
-- Confirmed empirically in a rolled-back local transaction: a story's
-- own author, deleting their own row directly via
-- `supabase.from('stories').delete()`, gets `DELETE 0` — the delete
-- "succeeds" (no error), the client optimistically removes it
-- locally, but the row is untouched server-side and reappears on the
-- next refetch. This RPC does the ownership check itself and deletes
-- via SECURITY DEFINER, which isn't subject to the caller's own SELECT
-- visibility at all.
-- ============================================================

create function public.delete_story(target_story_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from public.stories
  where id = target_story_id and author_id = auth.uid();

  if not found then
    raise exception 'Story not found or you are not the author';
  end if;
end;
$$;

revoke all on function public.delete_story(uuid) from public;
grant execute on function public.delete_story(uuid) to authenticated;
