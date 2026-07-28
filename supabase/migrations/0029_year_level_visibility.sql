-- Kuo: year/level stays required at signup, but each user can hide it
-- afterward — a profile-level privacy toggle, not a per-post one like
-- is_anonymous. Because it's profile-level, hiding it should apply
-- retroactively everywhere it's shown (profile, past posts, past
-- comments), not just future ones — so unlike author_display_name/
-- author_year_level's SNAPSHOT-then-redact-on-is_anonymous pattern,
-- this redacts by live-joining profiles.show_year_level at READ time
-- in feed_posts and the new comments_feed view, on top of the
-- existing snapshot columns (which stay as-is; only the display
-- expression changes).
-- Run after 0028_chat_media.sql.
-- Idempotent throughout so it can be safely re-run after a partial
-- failure (see 0027/0028's postmortems).

alter table public.profiles add column if not exists show_year_level boolean not null default true;

-- ============================================================
-- 1. feed_posts: extend the existing is_anonymous CASE WHEN on
-- author_year_level with a second condition. Column order is
-- untouched (same columns as 0016_avatars.sql, in the same order) —
-- only this one column's expression changes, which CREATE OR REPLACE
-- VIEW allows.
-- ============================================================
create or replace view public.feed_posts
with (security_invoker = false)
as
select
  p.id,
  p.content,
  p.image_url,
  p.is_anonymous,
  p.is_spotlight,
  p.category,
  p.lost_or_found,
  p.poll_options,
  p.created_at,
  case when p.is_anonymous then null else p.author_display_name end as author_display_name,
  case
    when p.is_anonymous then null
    when not coalesce((select pr.show_year_level from public.profiles pr where pr.id = p.author_id), true) then null
    else p.author_year_level
  end as author_year_level,
  case when p.is_anonymous then null else p.author_school end as school,
  (p.author_id = auth.uid()) as is_mine,
  (select count(*) from public.likes l where l.post_id = p.id) as like_count,
  (select count(*) from public.comments c where c.post_id = p.id) as comment_count,
  exists (
    select 1 from public.likes l where l.post_id = p.id and l.user_id = auth.uid()
  ) as liked_by_me,
  exists (
    select 1 from public.bookmarks b where b.post_id = p.id and b.user_id = auth.uid()
  ) as bookmarked_by_me,
  (
    select jsonb_agg(coalesce(counts.cnt, 0) order by opt_idx)
    from generate_series(0, jsonb_array_length(coalesce(p.poll_options, '[]'::jsonb)) - 1) as opt_idx
    left join lateral (
      select count(*) as cnt from public.poll_votes v where v.post_id = p.id and v.selected_option = opt_idx
    ) counts on true
  ) as poll_vote_counts,
  (
    select v.selected_option from public.poll_votes v where v.post_id = p.id and v.user_id = auth.uid()
  ) as my_poll_vote,
  (select count(*) from public.shares s where s.post_id = p.id) as share_count,
  case
    when public.post_likers_visible(p) then (
      select coalesce(jsonb_agg(x), '[]'::jsonb)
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
  p.community_id,
  case when p.is_anonymous then null else p.author_avatar_url end as author_avatar_url
from public.posts p;

grant select on public.feed_posts to authenticated;

-- ============================================================
-- 2. comments_feed: comments have never had an anonymity concept
-- (comments_select_all already lets everyone read every comment
-- directly off the raw table), so this is a new, narrower view whose
-- only job is the same live show_year_level redaction — same "read
-- only through the view" pattern as feed_posts/stories_feed, added
-- here for comments for the first time. The client swaps its read
-- query from the raw comments table to this view; insert/delete stay
-- on the raw table (RLS already covers those correctly).
-- ============================================================
create or replace view public.comments_feed
with (security_invoker = false)
as
select
  c.id,
  c.post_id,
  c.author_id,
  c.author_display_name,
  case
    when not coalesce((select pr.show_year_level from public.profiles pr where pr.id = c.author_id), true) then null
    else c.author_year_level
  end as author_year_level,
  c.author_avatar_url,
  c.parent_comment_id,
  c.content,
  c.created_at
from public.comments c;

grant select on public.comments_feed to authenticated;
