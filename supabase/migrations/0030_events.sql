-- Kuo: Events — a new content type (create, discover, share, report),
-- explicitly NOT anonymous (creator always visible, same posture as
-- Kuo chat/comments/stories). Same "read only through a view, snapshot
-- + trigger-overwritten identity, no direct SELECT policy on the raw
-- table" pattern used for posts throughout this project.
--
-- School-scoping: unlike the main feed (schoolFilter is dormant
-- structural readiness, see use-feed.ts), events actively filter to
-- the viewer's own school, enforced in events_feed's WHERE clause —
-- safe to do directly here (no anonymity/redaction interaction to
-- worry about, since events are never anonymous).
--
-- Run after 0029_year_level_visibility.sql.
-- Idempotent throughout so it can be safely re-run after a partial
-- failure (see 0027/0028's postmortems).

-- ============================================================
-- 1. events
-- ============================================================
create table if not exists public.events (
  id uuid primary key default gen_random_uuid(),
  creator_id uuid not null references public.profiles (id) on delete cascade,
  title text not null check (char_length(trim(title)) between 1 and 120),
  description text check (description is null or char_length(trim(description)) <= 2000),
  photo_url text,
  location text not null check (char_length(trim(location)) between 1 and 200),
  start_time timestamptz not null,
  end_time timestamptz,
  school text not null,
  created_at timestamptz not null default now(),
  constraint events_end_after_start check (end_time is null or end_time >= start_time)
);

create index if not exists events_start_time_idx on public.events (start_time);
create index if not exists events_school_idx on public.events (school);

alter table public.events enable row level security;

-- No SELECT policy at all — same as `posts`, the only read path is
-- events_feed below (security_invoker=false, bypasses this). Direct
-- table access correctly returns zero rows.
drop policy if exists "events_insert_own" on public.events;
create policy "events_insert_own" on public.events
  for insert with check (creator_id = auth.uid());

drop policy if exists "events_delete_own" on public.events;
create policy "events_delete_own" on public.events
  for delete using (creator_id = auth.uid());

-- Never trust client-supplied identity/provenance — same pattern as
-- set_post_author_snapshot()/set_kuo_message_sender(). school is
-- snapshotted from the creator's own profile, not accepted from the
-- client, so events_feed's school-filter can't be spoofed by sending
-- a different school at creation time.
create or replace function public.set_event_creator()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  new.creator_id := auth.uid();
  select school into new.school from public.profiles where id = auth.uid();
  return new;
end;
$$;

drop trigger if exists trg_set_event_creator on public.events;
create trigger trg_set_event_creator
  before insert on public.events
  for each row execute function public.set_event_creator();

-- ============================================================
-- 2. event_interest — a lightweight "Interested" toggle, same shape
-- and same "own rows only, read in aggregate through the feed view"
-- posture as bookmarks (0002_bookmarks_and_reports.sql).
-- ============================================================
create table if not exists public.event_interest (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (event_id, user_id)
);

create index if not exists event_interest_event_id_idx on public.event_interest (event_id);
create index if not exists event_interest_user_id_idx on public.event_interest (user_id);

alter table public.event_interest enable row level security;

drop policy if exists "event_interest_select_own" on public.event_interest;
create policy "event_interest_select_own" on public.event_interest
  for select using (user_id = auth.uid());

drop policy if exists "event_interest_insert_own" on public.event_interest;
create policy "event_interest_insert_own" on public.event_interest
  for insert with check (user_id = auth.uid());

drop policy if exists "event_interest_delete_own" on public.event_interest;
create policy "event_interest_delete_own" on public.event_interest
  for delete using (user_id = auth.uid());

-- ============================================================
-- 3. events_feed — the only read path. School-filtered to the
-- caller's own school, soonest-first.
-- ============================================================
create or replace view public.events_feed
with (security_invoker = false)
as
select
  e.id,
  e.creator_id,
  pr.full_name as creator_display_name,
  pr.avatar_url as creator_avatar_url,
  e.title,
  e.description,
  e.photo_url,
  e.location,
  e.start_time,
  e.end_time,
  e.school,
  e.created_at,
  (e.creator_id = auth.uid()) as is_mine,
  (select count(*) from public.event_interest ei where ei.event_id = e.id) as interested_count,
  exists (
    select 1 from public.event_interest ei where ei.event_id = e.id and ei.user_id = auth.uid()
  ) as interested_by_me
from public.events e
join public.profiles pr on pr.id = e.creator_id
where e.school = (select p.school from public.profiles p where p.id = auth.uid())
order by e.start_time asc;

grant select on public.events_feed to authenticated;

-- ============================================================
-- 4. event-images storage bucket. Public + upload_token-keyed
-- folders, same pattern as post-images/story-images (not the private
-- chat-media pattern — event photos aren't ephemeral or sensitive).
-- No upsert used (one photo per event, uploaded once at creation), so
-- insert+select+delete is enough, matching post-images exactly — no
-- update policy needed.
-- ============================================================
insert into storage.buckets (id, name, public)
values ('event-images', 'event-images', true)
on conflict (id) do nothing;

drop policy if exists "event_images_insert_own" on storage.objects;
create policy "event_images_insert_own" on storage.objects
  for insert with check (
    bucket_id = 'event-images'
    and (storage.foldername(name))[1] = (
      select upload_token::text from public.profiles where id = auth.uid()
    )
  );

drop policy if exists "event_images_select_own" on storage.objects;
create policy "event_images_select_own" on storage.objects
  for select using (
    bucket_id = 'event-images'
    and (storage.foldername(name))[1] = (
      select upload_token::text from public.profiles where id = auth.uid()
    )
  );

drop policy if exists "event_images_delete_own" on storage.objects;
create policy "event_images_delete_own" on storage.objects
  for delete using (
    bucket_id = 'event-images'
    and (storage.foldername(name))[1] = (
      select upload_token::text from public.profiles where id = auth.uid()
    )
  );

-- ============================================================
-- 5. Extend reports to cover reporting an event — same admin-only
-- dashboard review pattern as posts/communities/kuo_messages, no new
-- SELECT policy (reports_insert_own already covers this unchanged,
-- it never referenced post_id).
-- ============================================================
alter table public.reports add column if not exists event_id uuid references public.events (id) on delete cascade;

alter table public.reports drop constraint if exists reports_exactly_one_target;
alter table public.reports add constraint reports_exactly_one_target check (
  (case when post_id is not null then 1 else 0 end)
  + (case when community_id is not null then 1 else 0 end)
  + (case when kuo_message_id is not null then 1 else 0 end)
  + (case when event_id is not null then 1 else 0 end) = 1
);

-- Column order matches 0025_kuo_reports.sql exactly; new event
-- columns appended at the end.
create or replace view public.reports_review
with (security_invoker = false)
as
select
  r.id as report_id,
  r.reason,
  r.created_at as reported_at,
  p.id as post_id,
  p.content as post_content,
  p.is_anonymous as post_is_anonymous,
  author.id as author_id,
  author.full_name as author_name,
  author.created_at as author_account_created_at,
  (author.created_at > now() - interval '48 hours') as author_is_new,
  reporter.id as reporter_id,
  reporter.full_name as reporter_name,
  (reporter.created_at > now() - interval '48 hours') as reporter_is_new,
  case
    when r.post_id is not null then 'post'
    when r.community_id is not null then 'community'
    when r.kuo_message_id is not null then 'kuo_message'
    when r.event_id is not null then 'event'
  end as target_type,
  c.id as community_id,
  c.name as community_name,
  km.id as kuo_message_id,
  km.content as kuo_message_content,
  km.sender_id as kuo_message_sender_id,
  km.sender_display_name as kuo_message_sender_name,
  ev.id as event_id,
  ev.title as event_title,
  ev.creator_id as event_creator_id
from public.reports r
left join public.posts p on p.id = r.post_id
left join public.communities c on c.id = r.community_id
left join public.kuo_messages km on km.id = r.kuo_message_id
left join public.events ev on ev.id = r.event_id
left join public.profiles author on author.id = coalesce(p.author_id, c.created_by, km.sender_id, ev.creator_id)
join public.profiles reporter on reporter.id = r.reporter_id
order by r.created_at desc;
