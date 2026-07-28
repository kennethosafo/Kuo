-- "Hide content categories" — a per-reader preference (not per-author,
-- unlike everything redacted elsewhere in feed_posts), following the
-- same auth.uid()-correlated-subquery WHERE-clause shape already used
-- by events_feed's school filter (0050_event_media.sql).
--
-- Run after 0066_block_actions.sql.

alter table public.profiles add column if not exists hidden_categories text[] not null default '{}';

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
where not public.is_blocked_either_way(p.author_id)
  and (
    p.author_id = auth.uid()
    or p.category <> all (
      coalesce((select pr.hidden_categories from public.profiles pr where pr.id = auth.uid()), array[]::text[])
    )
  );
