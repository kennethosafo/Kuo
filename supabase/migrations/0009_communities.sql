-- Kuo: Communities (campus groups/clubs). Admin-seeded — there is no
-- app-facing "create community" flow, only join/leave. New communities
-- are added directly in the Supabase dashboard (Table Editor or SQL
-- Editor), the same way Spotlight posts are admin-only.
-- Run after 0008_shares_and_likers.sql.

-- ============================================================
-- 1. communities
-- ============================================================
create table public.communities (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 1 and 80),
  description text check (description is null or char_length(description) <= 200),
  created_at timestamptz not null default now()
);

alter table public.communities enable row level security;

-- Readable by everyone signed in. No insert/update/delete policy at
-- all — RLS default-denies writes for the authenticated role, so only
-- you (via the dashboard, which bypasses RLS as table owner) can add
-- or edit communities.
create policy "communities_select_all" on public.communities
  for select using (true);

-- ============================================================
-- 2. community_members
-- ============================================================
create table public.community_members (
  id uuid primary key default gen_random_uuid(),
  community_id uuid not null references public.communities (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  joined_at timestamptz not null default now(),
  unique (community_id, user_id)
);

create index community_members_community_id_idx on public.community_members (community_id);
create index community_members_user_id_idx on public.community_members (user_id);

alter table public.community_members enable row level security;

-- No SELECT policy: membership is only ever read in aggregate
-- (member_count, joined_by_me) via communities_with_membership below,
-- same "aggregate only" posture as likes/shares — this keeps a full
-- member roster from being scraped directly.
create policy "community_members_insert_own" on public.community_members
  for insert with check (user_id = auth.uid());

create policy "community_members_delete_own" on public.community_members
  for delete using (user_id = auth.uid());

-- ============================================================
-- 3. communities_with_membership (the only way to read communities
-- with membership state, mirroring the feed_posts pattern)
-- ============================================================
create view public.communities_with_membership
with (security_invoker = false)
as
select
  c.id,
  c.name,
  c.description,
  c.created_at,
  (select count(*) from public.community_members m where m.community_id = c.id) as member_count,
  exists (
    select 1 from public.community_members m where m.community_id = c.id and m.user_id = auth.uid()
  ) as joined_by_me
from public.communities c
order by c.name asc;

grant select on public.communities_with_membership to authenticated;

-- ============================================================
-- 4. posts.community_id — null means the general/global feed, set
-- means it only shows up in that community's own feed (kept separate
-- from "For you" rather than mixed in, so each has its own space).
-- ============================================================
alter table public.posts
  add column community_id uuid references public.communities (id) on delete cascade;

create index posts_community_id_idx on public.posts (community_id, created_at desc);

-- Replaces the original posts_insert_own from 0001_init.sql: same
-- author/spotlight checks, plus — when community_id is set — the
-- poster must actually be a member of that community. Table-qualified
-- as posts.community_id to avoid binding to community_members'
-- own community_id column inside the correlated subquery.
drop policy "posts_insert_own" on public.posts;

create policy "posts_insert_own" on public.posts
  for insert with check (
    author_id = auth.uid()
    and is_spotlight = false
    and (
      posts.community_id is null
      or exists (
        select 1 from public.community_members m
        where m.community_id = posts.community_id and m.user_id = auth.uid()
      )
    )
  );

-- ============================================================
-- 5. feed_posts view: append community_id. Appended at the very end,
-- after recent_likers — CREATE OR REPLACE VIEW errors if an existing
-- column is reordered or renamed, only new trailing columns are safe.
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
  end as recent_likers,
  p.community_id
from public.posts p;

grant select on public.feed_posts to authenticated;
