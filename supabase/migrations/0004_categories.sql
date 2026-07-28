-- Fie: post categories (Lost & Found, Confession, Hot Take,
-- Anonymous Advice) as one shared system, reusing the existing
-- anonymity redaction path — not a new one. Run after 0003.

-- ============================================================
-- 1. posts.category + posts.lost_or_found
-- ============================================================
-- A plain text + CHECK constraint, not a native Postgres enum type.
-- Adding a new category later is a one-line ALTER of this constraint;
-- a real enum type requires more ceremony (ALTER TYPE ... ADD VALUE
-- can't run inside the same transaction as its first use, values
-- can't be removed at all). Text + CHECK is the same pattern already
-- used everywhere else in this schema (is_anonymous, is_spotlight).
alter table public.posts add column category text not null default 'general'
  check (category in ('general', 'lost_and_found', 'confession', 'hot_take', 'anonymous_advice'));

-- Lost & Found's "Lost" vs "Found" sub-field — just a nullable column,
-- not a table, since it's only ever meaningful alongside category =
-- 'lost_and_found' and has exactly two states.
alter table public.posts add column lost_or_found text
  check (lost_or_found is null or lost_or_found in ('lost', 'found'));

create index posts_category_idx on public.posts (category);

-- ============================================================
-- 2. Force anonymity for confession / anonymous_advice
-- ============================================================
-- IMPORTANT — this is the one place that touches anonymity, and it
-- does so by feeding the *existing* mechanism, not building a new
-- one: it sets is_anonymous := true before the row is written, which
-- is the exact same flag the feed_posts view already redacts
-- author_display_name/author_year_level/school on. No second
-- redaction path, no new column to keep in sync.
--
-- This is enforced here (server-side, before the row is even
-- written) rather than only in the composer UI, so a hand-crafted API
-- call can't post a non-anonymous confession — same defense-in-depth
-- posture as author_id being overwritten below, which no client input
-- can override either.
create or replace function public.set_post_author_snapshot()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  new.author_id := auth.uid();

  if new.category in ('confession', 'anonymous_advice') then
    new.is_anonymous := true;
  end if;

  select full_name, year_level, school
    into new.author_display_name, new.author_year_level, new.author_school
    from public.profiles
    where id = auth.uid();
  return new;
end;
$$;

-- ============================================================
-- 3. feed_posts view: add category + lost_or_found
-- ============================================================
-- Neither field is an identity field, so neither needs redaction —
-- the existing CASE WHEN p.is_anonymous ... blocks for
-- author_display_name/author_year_level/school are copied verbatim,
-- unchanged, from 0003.
drop view if exists public.feed_posts;

create view public.feed_posts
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
  p.created_at,
  case when p.is_anonymous then null else p.author_display_name end as author_display_name,
  case when p.is_anonymous then null else p.author_year_level end as author_year_level,
  case when p.is_anonymous then null else p.author_school end as school,
  (p.author_id = auth.uid()) as is_mine,
  (select count(*) from public.likes l where l.post_id = p.id) as like_count,
  (select count(*) from public.comments c where c.post_id = p.id) as comment_count,
  exists (
    select 1 from public.likes l where l.post_id = p.id and l.user_id = auth.uid()
  ) as liked_by_me,
  exists (
    select 1 from public.bookmarks b where b.post_id = p.id and b.user_id = auth.uid()
  ) as bookmarked_by_me
from public.posts p;

grant select on public.feed_posts to authenticated;
