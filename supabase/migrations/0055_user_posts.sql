-- Kuo: get_user_posts — powers a "their Kasa" grid on the new
-- /user/[id] profile screen. feed_posts deliberately never exposes
-- author_id as a selectable column (0001/0047 and everywhere since):
-- the whole anonymity model depends on nobody being able to ask "show
-- me every post by author X" and get an anonymous one back. This
-- function is the one narrow, safe exception — it filters BEFORE
-- selecting from feed_posts, on the raw posts table's own author_id/
-- is_anonymous (never returned to the caller), so an anonymous post
-- can never appear in anyone's "their Kasa" grid, no matter whose
-- profile is being viewed. security definer is required only because
-- posts itself has no SELECT policy for authenticated (reads only
-- ever go through feed_posts) — the WHERE clause is what keeps this
-- safe, not the elevated privilege.
--
-- Run after 0054_connections.sql.

create or replace function public.get_user_posts(target_user_id uuid, p_limit int default 30, p_offset int default 0)
returns setof public.feed_posts
language sql
security definer
set search_path = public
stable
as $$
  select fp.*
  from public.posts p
  join public.feed_posts fp on fp.id = p.id
  where p.author_id = target_user_id
    and p.is_anonymous = false
  order by fp.created_at desc
  limit p_limit offset p_offset;
$$;

grant execute on function public.get_user_posts(uuid, int, int) to authenticated;
