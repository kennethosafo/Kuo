-- Two features requested after real-device testing:
--
-- 1. Editing your own post. A raw `posts_update_own` RLS policy was
--    tried and empirically confirmed broken first (not shipped) —
--    posts deliberately has zero SELECT policies at all (the only
--    read path is feed_posts, to keep anonymous authorship
--    unscrapeable), and Postgres requires an UPDATE target to also
--    satisfy SELECT visibility, so a raw update() call would silently
--    affect 0 rows every time, the exact same class of bug already
--    found and fixed for community_members this session. Fixed the
--    same way: a SECURITY DEFINER RPC instead of RLS. author_id,
--    created_at, is_spotlight, community_id, and the author_*
--    snapshot columns are protected simply by never being in this
--    function's SET list — there's no other sanctioned path to
--    mutate a post at all, so omission is a complete guarantee here,
--    no separate guard trigger needed.
--
-- 2. Tapping a post's avatar/name to open the author's profile.
--    feed_posts never exposed author_id at all (not even redacted) —
--    added here following the exact same case-when-anonymous pattern
--    already used for author_display_name/author_avatar_url/school.
create or replace function public.update_post(
  target_post_id uuid,
  new_content text,
  new_image_url text,
  new_is_anonymous boolean,
  new_category text,
  new_lost_or_found text,
  new_poll_options jsonb,
  new_audio_url text,
  new_audio_duration_seconds integer
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if public.current_user_is_banned() then
    raise exception 'Banned accounts cannot edit posts';
  end if;

  update public.posts
  set
    content = new_content,
    image_url = new_image_url,
    is_anonymous = new_is_anonymous,
    category = new_category,
    lost_or_found = new_lost_or_found,
    poll_options = new_poll_options,
    audio_url = new_audio_url,
    audio_duration_seconds = new_audio_duration_seconds
  where id = target_post_id and author_id = auth.uid();

  if not found then
    raise exception 'Post not found or you are not the author';
  end if;
end;
$$;

revoke execute on function public.update_post(uuid, text, text, boolean, text, text, jsonb, text, integer) from public;
grant execute on function public.update_post(uuid, text, text, boolean, text, text, jsonb, text, integer) to authenticated;

create or replace view public.feed_posts as
select
  id,
  content,
  image_url,
  is_anonymous,
  is_spotlight,
  category,
  lost_or_found,
  poll_options,
  created_at,
  case when is_anonymous then null else author_display_name end as author_display_name,
  case
    when is_anonymous then null
    when not coalesce((select pr.show_year_level from public.profiles pr where pr.id = p.author_id), true) then null
    else author_year_level
  end as author_year_level,
  case when is_anonymous then null else author_school end as school,
  author_id = auth.uid() as is_mine,
  (select count(*) from public.likes l where l.post_id = p.id) as like_count,
  (select count(*) from public.comments c where c.post_id = p.id) as comment_count,
  exists (select 1 from public.likes l where l.post_id = p.id and l.user_id = auth.uid()) as liked_by_me,
  exists (select 1 from public.bookmarks b where b.post_id = p.id and b.user_id = auth.uid()) as bookmarked_by_me,
  (
    select jsonb_agg(coalesce(counts.cnt, 0) order by opt_idx.opt_idx)
    from generate_series(0, jsonb_array_length(coalesce(p.poll_options, '[]'::jsonb)) - 1) opt_idx(opt_idx)
    left join lateral (
      select count(*) as cnt from public.poll_votes v where v.post_id = p.id and v.selected_option = opt_idx.opt_idx
    ) counts on true
  ) as poll_vote_counts,
  (select v.selected_option from public.poll_votes v where v.post_id = p.id and v.user_id = auth.uid()) as my_poll_vote,
  (select count(*) from public.shares s where s.post_id = p.id) as share_count,
  case
    when post_likers_visible(p.*) then (
      select coalesce(jsonb_agg(x.*), '[]'::jsonb)
      from (
        select pr.full_name
        from public.likes l
        join public.profiles pr on pr.id = l.user_id
        where l.post_id = p.id
        order by l.created_at desc
        limit 3
      ) x
    )
    else '[]'::jsonb
  end as recent_likers,
  community_id,
  case when is_anonymous then null else author_avatar_url end as author_avatar_url,
  audio_url,
  audio_duration_seconds,
  exists (select 1 from public.notification_mutes nm where nm.post_id = p.id and nm.user_id = auth.uid()) as is_thread_muted,
  search_vector,
  (select count(*) from public.bookmarks b where b.post_id = p.id) as bookmark_count,
  case
    when is_anonymous then false
    else coalesce((select pr.is_official from public.profiles pr where pr.id = p.author_id), false)
  end as author_is_official,
  case when is_anonymous then null else author_id end as author_id
from public.posts p
where not public.is_blocked_either_way(p.author_id)
  and (
    p.author_id = auth.uid()
    or p.category <> all (
      coalesce((select pr.hidden_categories from public.profiles pr where pr.id = auth.uid()), array[]::text[])
    )
  );
