-- Kuo: Discover — content discovery (engagement-ranked Kasa feed) and
-- Kuo discovery (Trending/New/Suggested lenses). Both are built as
-- read-only SQL functions that select FROM the already-protected
-- feed_posts / communities_with_membership views, never from the raw
-- posts/communities tables — this is the one thing to be paranoid
-- about here: a new ranking/surfacing path is exactly the kind of
-- code that could accidentally bypass anonymity redaction or
-- visibility scoping if it queried the underlying tables directly.
-- By building on top of the views instead, every existing protection
-- (anonymity nulling, private-Kuo exclusion) applies automatically
-- with zero duplicated logic to keep in sync.
--
-- Note on school-scoping specifically: feed_posts has no WHERE clause
-- restricting by school at all — use-feed.ts's own comment confirms
-- schoolFilter "is structural readiness for multi-campus, not an
-- active feature yet... the feed still shows everyone." Discover
-- matches that exactly (no school filter applied here either) rather
-- than inventing a restriction the main feed itself doesn't enforce.
-- If/when multi-campus school-scoping is actually turned on for the
-- main feed, this needs the same treatment then.
--
-- Run after 0046_stories_mirror_flag.sql.

-- ============================================================
-- 1. feed_posts: append bookmark_count. The ranking formula needs a
-- global bookmark count (not just bookmarked_by_me, which is
-- per-viewer) — computed the same way like_count/comment_count/
-- share_count already are. Column order matches 0040_search.sql
-- exactly, new column appended after search_vector (the last column).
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
  p.search_vector,
  (select count(*) from public.bookmarks b where b.post_id = p.id) as bookmark_count
from public.posts p;

grant select on public.feed_posts to authenticated;

-- ============================================================
-- 2. discover_feed — content discovery. "Hot" ranking: engagement
-- decayed by time, roughly (likes + comments*2 + shares*3 +
-- bookmarks*1.5) / (hours_since_created + 2)^1.5. Comments/shares are
-- weighted above a plain like because they cost more effort — a share
-- especially, since it means someone found the post worth putting
-- their own name behind elsewhere. The +2/^1.5 shape (a well-known
-- "hot ranking" form, the same family as Reddit's/HN's) means a
-- brand-new post with zero engagement never has to "catch up" from a
-- cold denominator, and old content fades smoothly rather than
-- hitting a hard age cutoff.
--
-- Only global Kasa is eligible (community_id is null) — matching
-- exactly what the default "For you" home feed already scopes to
-- (use-feed.ts: community posts stay out of the global feed). Kuo
-- chat/posts are a separate space; Discover doesn't reach into them.
--
-- Eligibility window is 30 days: not a visibility rule (nothing here
-- is hidden for being old — the decay already crushes an old post's
-- score toward zero), just a query-cost bound so ranking doesn't have
-- to score the entire all-time posts table on every page load.
--
-- Randomness: rather than literally splitting the page into "top-N
-- scored" + "random extra rows" (which risks skipping/duplicating
-- rows as different pages are fetched), ~15% of posts get a
-- pseudo-random effective score substituted in instead of their real
-- hotness score, chosen deterministically from hashtextextended(post
-- id, seed) — so a single seed's full ordering is stable across
-- pages (clean OFFSET pagination, no dupes/gaps), while a fresh seed
-- (a new value the client generates each time Discover is freshly
-- opened, not on every page) gives a different mix on the next visit.
-- The pseudo-random score is scaled to roughly the same range typical
-- engaged posts land in, so wildcards genuinely interleave through
-- the feed instead of clustering at one end.
-- ============================================================
create or replace function public.discover_feed(
  p_seed bigint,
  p_limit int default 20,
  p_offset int default 0
)
returns setof public.feed_posts
language sql
stable
as $$
  with pool as (
    select
      fp.id,
      fp.like_count,
      fp.comment_count,
      fp.share_count,
      fp.bookmark_count,
      fp.created_at,
      abs(hashtextextended(fp.id::text, p_seed)) as h
    from public.feed_posts fp
    where fp.community_id is null
      and fp.created_at > now() - interval '30 days'
  ),
  ranked as (
    select
      id,
      row_number() over (
        order by
          case
            when h % 100 < 15 then (h % 5000) / 100.0
            else (like_count * 1.0 + comment_count * 2.0 + share_count * 3.0 + bookmark_count * 1.5)
                 / power(extract(epoch from (now() - created_at)) / 3600.0 + 2, 1.5)
          end desc,
          id
      ) as rn
    from pool
  )
  select fp.*
  from public.feed_posts fp
  join ranked on ranked.id = fp.id
  order by ranked.rn
  limit p_limit offset p_offset;
$$;

grant execute on function public.discover_feed(bigint, int, int) to authenticated;

-- ============================================================
-- 3. discover_communities — Kuo discovery lenses. Reads from
-- communities_with_membership, which already excludes private Kuos
-- the caller hasn't joined (0042_kuo_channels.sql: `where
-- c.visibility = 'public' or <joined>`) — that protection carries
-- over automatically, nothing re-implemented here.
--
-- 'trending' ranks by message volume in the last 7 days rather than
-- new-member count: a burst of joins can come from one invite link
-- being shared once and doesn't mean the Kuo is actually active,
-- while message volume directly reflects people currently talking —
-- a more honest "activity" signal with the data this app already has.
-- 'new' is just created_at desc. 'suggested' is every public Kuo the
-- caller hasn't joined yet, newest first.
--
-- No separate "same school" filter: communities have no per-Kuo
-- school column, and every signed-up user is already the same school
-- by construction (signup is restricted to one university's email
-- domain — see EXPO_PUBLIC_UNIVERSITY_EMAIL_DOMAIN). "Same school as
-- the user" is therefore trivially true for every Kuo in this
-- single-campus deployment; there's nothing to additionally filter on
-- without inventing a school column communities don't have. If this
-- app goes multi-campus later, Suggested would need a real
-- communities.school snapshot (mirroring how posts.author_school
-- works) to do this filter for real.
-- ============================================================
create or replace function public.discover_communities(
  lens text,
  p_limit int default 30,
  p_offset int default 0
)
returns setof public.communities_with_membership
language sql
stable
as $$
  with pool as (
    select
      cwm.id,
      cwm.created_at,
      (
        select count(*) from public.kuo_messages km
        where km.community_id = cwm.id and km.created_at > now() - interval '7 days'
      ) as recent_message_count
    from public.communities_with_membership cwm
    where lens <> 'suggested' or not cwm.joined_by_me
  ),
  ranked as (
    select
      id,
      row_number() over (
        order by
          case when lens = 'trending' then recent_message_count end desc nulls last,
          case when lens in ('new', 'suggested') then created_at end desc nulls last,
          id
      ) as rn
    from pool
  )
  select cwm.*
  from public.communities_with_membership cwm
  join ranked on ranked.id = cwm.id
  order by ranked.rn
  limit p_limit offset p_offset;
$$;

grant execute on function public.discover_communities(text, int, int) to authenticated;
