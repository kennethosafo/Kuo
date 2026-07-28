-- Kuo: Stories — 24h ephemeral photo posts. Unlike regular posts,
-- Stories have no anonymous option; they're always identity-attached
-- (matches the reference's Instagram-style rail, and keeps the
-- anonymity system scoped to posts only, exactly as before).
--
-- Expiry is enforced by filtering `expires_at > now()` at read time in
-- stories_feed below, not a cron job — an expired story just stops
-- appearing in the view. No deletion sweep needed for the MVP; rows
-- are harmless left behind (never surfaced once past expiry).
-- Run after 0009_communities.sql.

-- ============================================================
-- 1. stories
-- ============================================================
create table public.stories (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references public.profiles (id) on delete cascade,
  -- Snapshot at post time, same "never trust client-supplied identity"
  -- pattern as posts/comments — filled in by the trigger below.
  author_display_name text,
  author_year_level text,
  image_url text not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '24 hours')
);

create index stories_author_id_idx on public.stories (author_id, created_at desc);
create index stories_expires_at_idx on public.stories (expires_at);

alter table public.stories enable row level security;

-- No SELECT policy on the raw table — same "only readable through the
-- view" posture as posts, so expiry and viewed_by_me are always
-- computed consistently rather than left to each caller to get right.

create policy "stories_insert_own" on public.stories
  for insert with check (author_id = auth.uid());

create policy "stories_delete_own" on public.stories
  for delete using (author_id = auth.uid());

create function public.set_story_author_snapshot()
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

create trigger trg_set_story_author_snapshot
  before insert on public.stories
  for each row execute function public.set_story_author_snapshot();

-- ============================================================
-- 2. story_views (aggregate-only, same posture as likes/shares — no
-- "who viewed my story" list in the MVP, just viewed_by_me)
-- ============================================================
create table public.story_views (
  id uuid primary key default gen_random_uuid(),
  story_id uuid not null references public.stories (id) on delete cascade,
  viewer_id uuid not null references public.profiles (id) on delete cascade,
  viewed_at timestamptz not null default now(),
  unique (story_id, viewer_id)
);

create index story_views_story_id_idx on public.story_views (story_id);

alter table public.story_views enable row level security;

-- No SELECT policy: view state is only ever read in aggregate
-- (viewed_by_me) via stories_feed, never as a raw list.
create policy "story_views_insert_own" on public.story_views
  for insert with check (viewer_id = auth.uid());

-- ============================================================
-- 3. stories_feed — only non-expired stories, with viewed_by_me.
-- ============================================================
create view public.stories_feed
with (security_invoker = false)
as
select
  s.id,
  s.author_id,
  s.author_display_name,
  s.author_year_level,
  s.image_url,
  s.created_at,
  s.expires_at,
  (s.author_id = auth.uid()) as is_mine,
  exists (
    select 1 from public.story_views v where v.story_id = s.id and v.viewer_id = auth.uid()
  ) as viewed_by_me
from public.stories s
where s.expires_at > now()
order by s.created_at asc;

grant select on public.stories_feed to authenticated;

-- ============================================================
-- 4. Storage bucket for story images (kept separate from
-- post-images since its lifecycle — always ~24h relevance — may
-- warrant a different cleanup policy later).
-- ============================================================
insert into storage.buckets (id, name, public)
values ('story-images', 'story-images', true)
on conflict (id) do nothing;

create policy "story_images_insert_own_folder" on storage.objects
  for insert with check (
    bucket_id = 'story-images'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "story_images_delete_own_folder" on storage.objects
  for delete using (
    bucket_id = 'story-images'
    and (storage.foldername(name))[1] = auth.uid()::text
  );
