-- Kuo: voice notes, phase 2 — posts and comments. Chat surfaces
-- (0034_voice_notes_chat.sql) are confirmed working end-to-end; this
-- rolls the same attachment pattern out to the remaining allowed
-- surfaces per the working-style request.
--
-- Unlike chat (where a voice note can stand in for the whole message),
-- posts and comments keep content strictly required — a voice note is
-- an additional optional attachment alongside the mandatory caption,
-- not a replacement. This avoids touching the NOT NULL/length check on
-- posts.content and comments.content that every existing renderer
-- assumes is always present.
--
-- Anonymity is NOT touched here — Confession/Anonymous Advice
-- (forced-anonymous categories) and the manual anonymous toggle only
-- ever gate whether the *composer* offers the mic (client-side, in
-- compose.tsx), same as they already gate whether it offers a photo
-- with a face in it or not — there is no identity signal inside an
-- audio file's URL/duration for redaction to strip, so no server-side
-- redaction logic changes.
--
-- Comments have no anonymity concept at all (no is_anonymous column,
-- author_display_name always shown) regardless of the parent post's
-- category, so the comment composer offers the mic unconditionally.
--
-- Run after 0034_voice_notes_chat.sql.
-- Idempotent throughout so it can be safely re-run after a partial
-- failure (see 0027/0028/0031's postmortems).

-- ============================================================
-- 1. posts: voice is mutually exclusive with image_url/poll_options —
-- mirrors the composer's existing single-attachment-slot UI (image
-- and poll are already mutually exclusive there), just extended to a
-- third option instead of two, enforced server-side so a hand-crafted
-- request can't combine them. 2-minute cap (vs chat's 5) — a post
-- attachment, not a conversation.
-- ============================================================
alter table public.posts add column if not exists audio_url text;
alter table public.posts add column if not exists audio_duration_seconds integer;

alter table public.posts drop constraint if exists posts_audio_consistency_check;
alter table public.posts add constraint posts_audio_consistency_check
  check (
    (audio_url is null) = (audio_duration_seconds is null)
    and (audio_duration_seconds is null or audio_duration_seconds between 1 and 120)
    and (audio_url is null or (image_url is null and poll_options is null))
  );

-- ============================================================
-- 2. comments: same shape, no mutual-exclusion needed (comments have
-- no other attachment type today).
-- ============================================================
alter table public.comments add column if not exists audio_url text;
alter table public.comments add column if not exists audio_duration_seconds integer;

alter table public.comments drop constraint if exists comments_audio_consistency_check;
alter table public.comments add constraint comments_audio_consistency_check
  check (
    (audio_url is null) = (audio_duration_seconds is null)
    and (audio_duration_seconds is null or audio_duration_seconds between 1 and 120)
  );

-- ============================================================
-- 3. feed_posts: append audio columns after author_avatar_url (the
-- last column as of 0029_year_level_visibility.sql). Column order
-- otherwise unchanged.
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
  p.audio_duration_seconds
from public.posts p;

grant select on public.feed_posts to authenticated;

-- ============================================================
-- 4. comments_feed: append audio columns after created_at (the last
-- column as of 0029_year_level_visibility.sql).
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
  c.created_at,
  c.audio_url,
  c.audio_duration_seconds
from public.comments c;

grant select on public.comments_feed to authenticated;
