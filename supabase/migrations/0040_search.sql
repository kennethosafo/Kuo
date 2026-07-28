-- Kuo: Task 2 — full-text search (Postgres tsvector/tsquery, no third-
-- party service), three scopes sharing the same underlying mechanism:
--   - Global: across all visible Kasa (posts) — through feed_posts,
--     same redaction/school-scoping posture as normal reads.
--   - This Kuo: within one Kuo's own chat history.
--   - My DMs: within the caller's own conversations.
--
-- Anonymity: the posts.search_vector column is built from `content`
-- ONLY — never author_display_name/author_school/etc (the fields
-- feed_posts redacts for anonymous posts) — so there's no author
-- identity in the index to begin with, and search_vector is exposed
-- through feed_posts itself (the same redacting view every other read
-- already goes through), not a new bypass. A search can never surface
-- more than the normal feed already would for the exact same post.
--
-- School-scoping: the normal feed's school filter is dormant
-- structural readiness, not an active restriction (see use-feed.ts) —
-- search matches that exact posture rather than inventing a stricter
-- rule the feed itself doesn't enforce yet.
--
-- Kuo chat / DM search need no redaction at all (neither is
-- anonymous), so search_vector lives directly on kuo_messages/messages
-- and is queried through the same RLS-gated tables client code already
-- reads from — RLS alone (kuo_messages_select_member /
-- messages_select_participant) is what keeps a search from ever
-- surfacing a Kuo you're not in or a DM that isn't yours.
--
-- Run after 0039_notifications.sql.
-- Idempotent throughout so it can be safely re-run after a partial
-- failure (see 0027/0028/0031's postmortems).

-- ============================================================
-- 1. posts.search_vector — generated + indexed, content only.
-- ============================================================
alter table public.posts add column if not exists search_vector tsvector
  generated always as (to_tsvector('english', coalesce(content, ''))) stored;

create index if not exists posts_search_vector_idx on public.posts using gin (search_vector);

-- ============================================================
-- 2. kuo_messages.search_vector
-- ============================================================
alter table public.kuo_messages add column if not exists search_vector tsvector
  generated always as (to_tsvector('english', coalesce(content, ''))) stored;

create index if not exists kuo_messages_search_vector_idx on public.kuo_messages using gin (search_vector);

-- ============================================================
-- 3. messages.search_vector (DMs)
-- ============================================================
alter table public.messages add column if not exists search_vector tsvector
  generated always as (to_tsvector('english', coalesce(content, ''))) stored;

create index if not exists messages_search_vector_idx on public.messages using gin (search_vector);

-- ============================================================
-- 4. feed_posts: append search_vector after is_thread_muted, the last
-- column as of 0039_notifications.sql. Exposed so the client can call
-- supabase-js's .textSearch('search_vector', query) directly against
-- this same redacting view — no separate search RPC needed, same
-- "read only through the view" posture as everything else here.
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
  case when p.is_anonymous then null else p.author_avatar_url end as author_avatar_url,
  p.audio_url,
  p.audio_duration_seconds,
  exists (
    select 1 from public.notification_mutes nm where nm.post_id = p.id and nm.user_id = auth.uid()
  ) as is_thread_muted,
  p.search_vector
from public.posts p;

grant select on public.feed_posts to authenticated;
