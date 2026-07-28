-- Yɛn MVP schema
-- Run this in the Supabase dashboard: SQL Editor -> New query -> paste -> Run.

create extension if not exists pgcrypto;

-- ============================================================
-- 0. University email domain
-- ============================================================
-- Stored as a row in a settings table (not hardcoded into the trigger
-- function) so you can change it later with a single UPDATE statement
-- instead of editing SQL. Replace the placeholder now if you already
-- know your domain, or come back and run just this block later:
--   update public.app_config set value = 'your.domain.edu.gh'
--   where key = 'university_email_domain';
create table public.app_config (
  key text primary key,
  value text not null
);

insert into public.app_config (key, value)
values ('university_email_domain', 'st.university.edu.gh');

alter table public.app_config enable row level security;
-- Deliberately no policies here: this table isn't readable by the
-- anon/authenticated roles at all. Only the SECURITY DEFINER trigger
-- function below can read it, because a table's owner bypasses its
-- own RLS by default.

-- ============================================================
-- 1. profiles
-- ============================================================
-- One row per verified user. id is the same uuid as auth.users.id,
-- so a profile only exists once someone has an authenticated account.
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null check (char_length(trim(full_name)) between 1 and 80),
  year_level text not null check (char_length(trim(year_level)) between 1 and 40),
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

-- Everyone can only read/write their own profile row directly.
-- Other users' display names reach the client only through the
-- snapshot columns on posts/comments (see below) or the feed view,
-- never through a direct profiles lookup — that's what keeps
-- anonymous posts actually anonymous.
create policy "profiles_select_own" on public.profiles
  for select using (auth.uid() = id);

create policy "profiles_insert_own" on public.profiles
  for insert with check (auth.uid() = id);

create policy "profiles_update_own" on public.profiles
  for update using (auth.uid() = id);

-- ============================================================
-- 2. posts
-- ============================================================
create table public.posts (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references public.profiles (id) on delete cascade,
  -- Snapshot of the author's name/level at post time, filled in by a
  -- trigger (never trust a client-supplied name). Lets the feed avoid
  -- joining profiles at read time, and lets us redact it for anonymous
  -- posts without ever exposing author_id to other users.
  author_display_name text,
  author_year_level text,
  content text not null check (char_length(trim(content)) between 1 and 2000),
  image_url text,
  is_anonymous boolean not null default false,
  is_spotlight boolean not null default false,
  created_at timestamptz not null default now()
);

create index posts_created_at_idx on public.posts (created_at desc);
create index posts_spotlight_created_at_idx on public.posts (is_spotlight, created_at desc);

alter table public.posts enable row level security;

-- No SELECT policy on this table at all, for any role. The only
-- supported way to read posts is the public.feed_posts view below,
-- which redacts authorship for anonymous posts. This means even a
-- hand-crafted API request that bypasses the app UI cannot read the
-- raw posts table directly.

create policy "posts_insert_own" on public.posts
  for insert with check (
    author_id = auth.uid()
    and is_spotlight = false -- normal users can never create a Spotlight post
  );

create policy "posts_delete_own" on public.posts
  for delete using (author_id = auth.uid());

-- Fills author_id/author_display_name/author_year_level from the
-- caller's real profile, ignoring whatever the client sent for them.
create function public.set_post_author_snapshot()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  new.author_id := auth.uid();
  select full_name, year_level
    into new.author_display_name, new.author_year_level
    from public.profiles
    where id = auth.uid();
  return new;
end;
$$;

create trigger trg_set_post_author_snapshot
  before insert on public.posts
  for each row execute function public.set_post_author_snapshot();

-- ============================================================
-- 3. likes
-- ============================================================
create table public.likes (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (post_id, user_id) -- one like per person per post
);

create index likes_post_id_idx on public.likes (post_id);

alter table public.likes enable row level security;

-- No SELECT policy: likes are only ever read in aggregate (like_count,
-- liked_by_me) via the feed_posts view, never as a raw list.

create policy "likes_insert_own" on public.likes
  for insert with check (user_id = auth.uid());

create policy "likes_delete_own" on public.likes
  for delete using (user_id = auth.uid());

-- ============================================================
-- 4. comments
-- ============================================================
-- Comments are NOT subject to the anonymous toggle (only posts are),
-- so unlike posts they can be read directly with a simple policy.
create table public.comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts (id) on delete cascade,
  author_id uuid not null references public.profiles (id) on delete cascade,
  author_display_name text,
  author_year_level text,
  content text not null check (char_length(trim(content)) between 1 and 1000),
  created_at timestamptz not null default now()
);

create index comments_post_id_idx on public.comments (post_id, created_at);

alter table public.comments enable row level security;

create policy "comments_select_all" on public.comments
  for select using (true);

create policy "comments_insert_own" on public.comments
  for insert with check (author_id = auth.uid());

create policy "comments_delete_own" on public.comments
  for delete using (author_id = auth.uid());

create function public.set_comment_author_snapshot()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  new.author_id := auth.uid();
  select full_name, year_level
    into new.author_display_name, new.author_year_level
    from public.profiles
    where id = auth.uid();
  return new;
end;
$$;

create trigger trg_set_comment_author_snapshot
  before insert on public.comments
  for each row execute function public.set_comment_author_snapshot();

-- ============================================================
-- 5. feed_posts view (the only way to read posts)
-- ============================================================
-- Views run with the privileges of their owner (the role that runs this
-- migration) for the tables they touch, not the privileges of whoever
-- queries the view. That's what lets this view read the otherwise
-- unreadable posts/likes tables while still enforcing anonymity per row.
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
  ) as liked_by_me
from public.posts p;

grant select on public.feed_posts to authenticated;

-- ============================================================
-- 6. University email domain enforcement
-- ============================================================
-- Runs on every signup attempt, before Supabase Auth creates the user.
-- This is enforced even if someone calls the Auth API directly and
-- skips the app entirely.
create function public.enforce_university_email_domain()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  allowed_domain text;
begin
  select value into allowed_domain
    from public.app_config
    where key = 'university_email_domain';

  if allowed_domain is null or allowed_domain = '' then
    return new; -- fail open only if the setting was never configured
  end if;

  if new.email is null or new.email !~* ('^[^@]+@' || allowed_domain || '$') then
    raise exception 'Sign-up is restricted to @% email addresses', allowed_domain;
  end if;

  return new;
end;
$$;

create trigger trg_enforce_university_email_domain
  before insert on auth.users
  for each row execute function public.enforce_university_email_domain();

-- ============================================================
-- 7. Storage bucket for post images
-- ============================================================
insert into storage.buckets (id, name, public)
values ('post-images', 'post-images', true)
on conflict (id) do nothing;

-- Users may only upload into a folder named after their own user id
-- (e.g. post-images/<user-id>/photo.jpg). Public read is handled by
-- the bucket's public flag, not a policy.
create policy "post_images_insert_own_folder" on storage.objects
  for insert with check (
    bucket_id = 'post-images'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "post_images_delete_own_folder" on storage.objects
  for delete using (
    bucket_id = 'post-images'
    and (storage.foldername(name))[1] = auth.uid()::text
  );
