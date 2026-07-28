-- Fie: polls. Genuinely new logic (vote storage), unlike the category
-- system in 0004 which just reused existing anonymity infrastructure.
-- Run after 0004_categories.sql.

-- ============================================================
-- 1. posts.poll_options
-- ============================================================
-- jsonb array of option label strings, e.g. ["Jollof", "Waakye"].
-- Chosen over a native Postgres text[] for two reasons: it stays
-- flexible if options ever need more than a label (an emoji, a color)
-- without a migration, since it'd just be an array of objects instead
-- of an array of strings — same column, no schema change. And jsonb's
-- array functions (jsonb_array_length, jsonb_array_elements) are what
-- the vote-count aggregation below and the bounds-check trigger use
-- directly. Null for every non-poll post; that null-ness is what
-- marks a post as a poll everywhere else in this migration (feed
-- view, vote trigger) rather than a separate is_poll flag that could
-- drift out of sync with it.
alter table public.posts add column poll_options jsonb
  check (
    poll_options is null
    or (jsonb_typeof(poll_options) = 'array' and jsonb_array_length(poll_options) between 2 and 4)
  );

-- ============================================================
-- 2. poll_votes
-- ============================================================
create table public.poll_votes (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  selected_option integer not null,
  created_at timestamptz not null default now(),
  unique (post_id, user_id) -- one vote per person per poll
);

create index poll_votes_post_id_idx on public.poll_votes (post_id);

alter table public.poll_votes enable row level security;

-- No SELECT policy: like likes, votes are only ever read in aggregate
-- (poll_vote_counts, my_poll_vote) via the feed_posts view below,
-- never as a raw list of who-voted-for-what.
create policy "poll_votes_insert_own" on public.poll_votes
  for insert with check (user_id = auth.uid());

-- Overwrites user_id server-side (never trust the client for it, same
-- posture as author_id on posts/comments) and rejects the vote if the
-- target post isn't actually a poll, or the option index is out of
-- range for that poll's options array.
create function public.validate_poll_vote()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_option_count integer;
begin
  new.user_id := auth.uid();

  select jsonb_array_length(poll_options) into v_option_count
    from public.posts
    where id = new.post_id;

  if v_option_count is null then
    raise exception 'Post % is not a poll', new.post_id;
  end if;

  if new.selected_option < 0 or new.selected_option >= v_option_count then
    raise exception 'Invalid poll option % for post %', new.selected_option, new.post_id;
  end if;

  return new;
end;
$$;

create trigger trg_validate_poll_vote
  before insert on public.poll_votes
  for each row execute function public.validate_poll_vote();

-- ============================================================
-- 3. feed_posts view: add poll_options, poll_vote_counts, my_poll_vote
-- ============================================================
-- None of these are identity fields, so none need the anonymity
-- redaction CASE WHEN treatment — a poll's options and vote counts
-- are visible the same way whether or not the post is anonymous
-- (anonymity here still only hides *who posted it*, same as before).
--
-- poll_vote_counts is built from generate_series over the option
-- count rather than a plain GROUP BY so that options nobody has voted
-- for yet still show up as 0 instead of being missing from the array
-- — the client indexes into this array by option position, so a
-- missing entry would misalign every option after it.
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
  ) as my_poll_vote
from public.posts p;

grant select on public.feed_posts to authenticated;
