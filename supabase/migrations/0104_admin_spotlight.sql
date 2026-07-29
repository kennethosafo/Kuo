-- Admin spotlight curation. Spotlight pins a post to the top of every
-- feed (is_spotlight desc ordering, 0001) and is deliberately
-- impossible for normal users to set (the insert policy hard-blocks
-- is_spotlight = true, 0001/0075) — until now the ONLY way to flag a
-- post was raw SQL / the Supabase Table Editor as project owner. This
-- turns curation into a one-click audited admin action instead.
--
-- admin_set_spotlight() is SECURITY DEFINER gated on
-- current_admin_role() — the same choke point every admin RPC uses
-- (0074/0091), keeping the dashboard's no-service-role-key posture.
-- The audit entry distinguishes set vs unset via the action name,
-- and is only written when the target post actually exists.
--
-- Run after 0103_shared_qa_profile_messages.sql.

create or replace function public.admin_set_spotlight(target uuid, make_spotlight boolean, reason text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if public.current_admin_role() is null then
    raise exception 'Not an admin';
  end if;

  update public.posts set is_spotlight = make_spotlight where id = target;
  if not found then
    raise exception 'Post not found';
  end if;

  insert into public.moderation_actions (actor_id, action, target_type, target_id, reason)
  values (auth.uid(), case when make_spotlight then 'set_spotlight' else 'unset_spotlight' end, 'post', target, reason);
end;
$$;

revoke execute on function public.admin_set_spotlight(uuid, boolean, text) from public;
grant execute on function public.admin_set_spotlight(uuid, boolean, text) to authenticated;

-- The dashboard's spotlight management page needs to SEE what's
-- currently pinned — posts has no SELECT policy by design (0001), so
-- the list comes through a gated definer like every other admin read.
create or replace function public.get_spotlight_posts()
returns table (id uuid, content text, author_display_name text, created_at timestamptz)
language plpgsql
security definer
set search_path = public
as $$
begin
  if public.current_admin_role() is null then
    raise exception 'Not an admin';
  end if;

  return query
  select p.id, p.content, p.author_display_name, p.created_at
  from public.posts p
  where p.is_spotlight
  order by p.created_at desc;
end;
$$;

revoke execute on function public.get_spotlight_posts() from public;
grant execute on function public.get_spotlight_posts() to authenticated;
