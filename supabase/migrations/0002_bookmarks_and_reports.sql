-- Fie: bookmarks (save a post for later) and reports (flag a post for review)
-- Run this in the Supabase SQL Editor after 0001_init.sql.

-- ============================================================
-- 1. bookmarks
-- ============================================================
-- Mirrors the likes table shape: private per-user, only ever read
-- in aggregate (bookmarked_by_me) or as "my saved posts", never as a
-- public list of who bookmarked what.
create table public.bookmarks (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (post_id, user_id)
);

create index bookmarks_post_id_idx on public.bookmarks (post_id);
create index bookmarks_user_id_idx on public.bookmarks (user_id);

alter table public.bookmarks enable row level security;

-- Users can only see/manage their own bookmark rows directly (needed
-- for the "My saved posts" screen, unlike likes which are only ever
-- read in aggregate through the feed view).
create policy "bookmarks_select_own" on public.bookmarks
  for select using (user_id = auth.uid());

create policy "bookmarks_insert_own" on public.bookmarks
  for insert with check (user_id = auth.uid());

create policy "bookmarks_delete_own" on public.bookmarks
  for delete using (user_id = auth.uid());

-- Add bookmarked_by_me to the feed view so cards can show save state
-- without a second round trip.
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
  p.created_at,
  case when p.is_anonymous then null else p.author_display_name end as author_display_name,
  case when p.is_anonymous then null else p.author_year_level end as author_year_level,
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

-- ============================================================
-- 2. reports
-- ============================================================
-- A lightweight flag queue for a human (you) to review manually in
-- the dashboard — no automated moderation actions in the MVP.
create table public.reports (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts (id) on delete cascade,
  reporter_id uuid not null references public.profiles (id) on delete cascade,
  reason text not null check (char_length(trim(reason)) between 1 and 500),
  created_at timestamptz not null default now()
);

create index reports_post_id_idx on public.reports (post_id);

alter table public.reports enable row level security;

-- Deliberately no SELECT policy: reporters cannot see the report
-- queue (nor anyone else's reports) through the app. Only you,
-- reviewing directly in the Supabase dashboard, can read this table.
create policy "reports_insert_own" on public.reports
  for insert with check (reporter_id = auth.uid());

create function public.set_report_reporter()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  new.reporter_id := auth.uid();
  return new;
end;
$$;

create trigger trg_set_report_reporter
  before insert on public.reports
  for each row execute function public.set_report_reporter();
