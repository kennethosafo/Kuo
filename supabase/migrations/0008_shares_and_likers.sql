-- Kuo: (1) share_count, an aggregate-only counter mirroring like_count
-- (fired when a user completes the native share sheet for a post), and
-- (2) recent_likers, a limited identity reveal for the like avatar
-- stack — ONLY for posts where liking isn't itself sensitive.
--
-- Anonymity-adjacent note: this does not touch the existing author
-- redaction (feed_posts still redacts author_display_name/
-- author_year_level/school via CASE WHEN is_anonymous exactly as
-- before). What it DOES change is the previously-strict "likes are
-- read in aggregate only, never as a raw list" rule from 0001_init.sql
-- — that was a deliberate privacy boundary, and this migration
-- reopens it, but only for posts that are not anonymous and not in a
-- sensitive category (confession / anonymous_advice / hot_take). For
-- those posts, likers stay aggregate-only, same as before.
-- Run after 0007_comment_threading.sql.

-- ============================================================
-- 1. shares (aggregate-only, same shape/RLS as likes)
-- ============================================================
create table public.shares (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now()
);

create index shares_post_id_idx on public.shares (post_id);

alter table public.shares enable row level security;

-- No SELECT policy: shares are only ever read in aggregate
-- (share_count) via the feed_posts view, never as a raw list.

create policy "shares_insert_own" on public.shares
  for insert with check (user_id = auth.uid());

-- ============================================================
-- 2. Helper: does a post qualify for liker-identity reveal?
-- ============================================================
create or replace function public.post_likers_visible(p public.posts)
returns boolean
language sql
immutable
as $$
  select not p.is_anonymous and p.category not in ('confession', 'anonymous_advice', 'hot_take');
$$;

-- ============================================================
-- 3. feed_posts view: add share_count + recent_likers
-- ============================================================
create or replace view public.feed_posts
with (security_invoker = false)
as
-- Column order below matches the existing view exactly (0005_polls.sql)
-- up through my_poll_vote — CREATE OR REPLACE VIEW can only append new
-- columns at the end, it errors if an existing column is reordered or
-- renamed. share_count and recent_likers are the new trailing columns.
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
  end as recent_likers
from public.posts p;

grant select on public.feed_posts to authenticated;

-- ============================================================
-- 4. get_post_likers: full liker list for the "liked by" screen.
-- SECURITY DEFINER so it can read the otherwise-unreadable likes
-- table, but it enforces the same post_likers_visible() gate
-- server-side — calling it directly for a confession/anonymous post
-- returns an empty set no matter what the client sends.
-- ============================================================
create or replace function public.get_post_likers(target_post_id uuid)
returns table (user_id uuid, full_name text, year_level text)
language sql
security definer
set search_path = public
as $$
  select pr.id, pr.full_name, pr.year_level
  from public.likes l
  join public.profiles pr on pr.id = l.user_id
  join public.posts p on p.id = l.post_id
  where l.post_id = target_post_id
    and public.post_likers_visible(p)
  order by l.created_at desc;
$$;

grant execute on function public.get_post_likers(uuid) to authenticated;
