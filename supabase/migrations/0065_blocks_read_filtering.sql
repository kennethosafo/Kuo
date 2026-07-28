-- Thread blocks through every personal-space read surface. Without
-- this, a block only stops future interactions but does nothing about
-- content already visible — a blocked user's posts, comments, stories,
-- profile, likes, and notifications would all still show up everywhere.
--
-- Each view/function below is reproduced in full (verified against the
-- live definition via pg_get_viewdef/pg_get_functiondef before writing
-- this) with exactly one addition: a `not is_blocked_either_way(...)`
-- filter on the content's author/actor. Column lists and every other
-- clause are unchanged from their current definitions.
--
-- Run after 0064_blocks.sql.

-- ============================================================
-- 1. feed_posts — filters cascade automatically to discover_feed and
-- get_user_posts, since both select from this view.
-- ============================================================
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
  end as author_is_official
from public.posts p
where not public.is_blocked_either_way(p.author_id);

-- ============================================================
-- 2. comments_feed
-- ============================================================
create or replace view public.comments_feed as
select
  id,
  post_id,
  author_id,
  author_display_name,
  case
    when not coalesce((select pr.show_year_level from public.profiles pr where pr.id = c.author_id), true) then null
    else author_year_level
  end as author_year_level,
  author_avatar_url,
  parent_comment_id,
  content,
  created_at,
  audio_url,
  audio_duration_seconds
from public.comments c
where not public.is_blocked_either_way(c.author_id);

-- ============================================================
-- 3. notifications_feed — actor_id is nullable, so the block check is
-- guarded rather than applied unconditionally (NULL would otherwise
-- silently exclude every row with no actor, if any type ever has one).
-- ============================================================
create or replace view public.notifications_feed as
select
  n.id,
  n.type,
  n.read_at,
  n.created_at,
  n.actor_id,
  actor.full_name as actor_display_name,
  actor.avatar_url as actor_avatar_url,
  n.post_id,
  left(p.content, 140) as post_preview,
  n.comment_id,
  left(c.content, 140) as comment_preview,
  n.community_id,
  comm.name as community_name,
  n.kuo_message_id,
  left(km.content, 140) as kuo_message_preview
from public.notifications n
left join public.profiles actor on actor.id = n.actor_id
left join public.posts p on p.id = n.post_id
left join public.comments c on c.id = n.comment_id
left join public.communities comm on comm.id = n.community_id
left join public.kuo_messages km on km.id = n.kuo_message_id
where n.recipient_id = auth.uid()
  and (n.actor_id is null or not public.is_blocked_either_way(n.actor_id))
order by n.created_at desc;

-- ============================================================
-- 4. stories_feed — had no author-filtering of any kind before this.
-- ============================================================
create or replace view public.stories_feed as
select
  id,
  author_id,
  author_display_name,
  author_year_level,
  image_url,
  created_at,
  expires_at,
  author_id = auth.uid() as is_mine,
  exists (select 1 from public.story_views v where v.story_id = s.id and v.viewer_id = auth.uid()) as viewed_by_me,
  author_avatar_url,
  media_type,
  video_url,
  caption,
  is_front_camera
from public.stories s
where expires_at > now()
  and not public.is_blocked_either_way(s.author_id)
order by created_at;

-- ============================================================
-- 5. profiles_search — a blocked user was still fully findable/
-- DM-able through search before this.
-- ============================================================
create or replace view public.profiles_search as
select id, full_name, year_level, school, avatar_url
from public.profiles
where id <> auth.uid()
  and not public.is_blocked_either_way(id);

-- ============================================================
-- 6. get_post_likers — reads likes/profiles directly, not feed_posts,
-- so it needs its own independent filter.
-- ============================================================
create or replace function public.get_post_likers(target_post_id uuid)
returns table(user_id uuid, full_name text, year_level text, avatar_url text)
language sql
security definer
set search_path = public
as $$
  select pr.id, pr.full_name, pr.year_level, pr.avatar_url
  from public.likes l
  join public.profiles pr on pr.id = l.user_id
  join public.posts p on p.id = l.post_id
  where l.post_id = target_post_id
    and public.post_likers_visible(p)
    and not public.is_blocked_either_way(l.user_id)
  order by l.created_at desc;
$$;
