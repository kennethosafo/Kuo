-- Fie: open signup (no domain gate) + required school field + admin
-- report-review helper. Run this in the Supabase SQL Editor after
-- 0001_init.sql and 0002_bookmarks_and_reports.sql.

-- ============================================================
-- 1. Disable the university email domain trigger
-- ============================================================
-- The trigger is dropped (so it no longer runs), but the function and
-- the app_config table are left in place on purpose. If you want to
-- reintroduce domain-gating later — e.g. per-campus once a campus's
-- domain is confirmed — you only need to re-run:
--   create trigger trg_enforce_university_email_domain
--     before insert on auth.users
--     for each row execute function public.enforce_university_email_domain();
-- No new migration required for that; this one is enough on its own.
drop trigger if exists trg_enforce_university_email_domain on auth.users;

-- ============================================================
-- 2. profiles.school
-- ============================================================
-- Free text, not a foreign key into a fixed list — the app validates
-- against a starter list of known Ghanaian universities client-side
-- (with an "Other" free-text fallback), but the database stays
-- flexible so new schools don't need a migration to add.
alter table public.profiles add column school text;

-- Backfill the one existing test profile so the NOT NULL + check
-- constraint below can be added without failing.
update public.profiles set school = 'Unspecified' where school is null;

alter table public.profiles
  alter column school set not null;

alter table public.profiles
  add constraint profiles_school_length check (char_length(trim(school)) between 1 and 120);

-- ============================================================
-- 3. posts.author_school (snapshot, same pattern as author_display_name)
-- ============================================================
alter table public.posts add column author_school text;

-- Backfill existing posts from their author's current profile.
update public.posts p
set author_school = pr.school
from public.profiles pr
where pr.id = p.author_id and p.author_school is null;

-- Extend the existing snapshot trigger to also capture school. This
-- is the same trigger from 0001 — replacing its body, not its
-- security model (still security definer, still overwrites whatever
-- the client sent, still keyed off auth.uid()).
create or replace function public.set_post_author_snapshot()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  new.author_id := auth.uid();
  select full_name, year_level, school
    into new.author_display_name, new.author_year_level, new.author_school
    from public.profiles
    where id = auth.uid();
  return new;
end;
$$;

-- ============================================================
-- 4. feed_posts view: add school, same anonymity redaction pattern
-- ============================================================
-- IMPORTANT: this is the one place that touches the anonymity
-- redaction logic, and it does so by exactly extending the existing
-- pattern (same CASE WHEN p.is_anonymous ...), not changing it.
-- Anonymous posts still hide author_display_name/author_year_level,
-- and now also school, exactly the same way.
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

-- ============================================================
-- 5. Admin-only report review helper (dashboard use only)
-- ============================================================
-- Does not change the reports table, its RLS, or the app-facing
-- report-submission flow at all — this is purely an additive
-- convenience view for you to query in the SQL Editor when reviewing
-- reports. It is not granted to authenticated/anon, so the app can
-- never read it; only the dashboard (which bypasses RLS as the table
-- owner) can. "New account" is computed on the fly from created_at
-- (< 48h old at the time you run the query), not stored anywhere.
create view public.reports_review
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
  (reporter.created_at > now() - interval '48 hours') as reporter_is_new
from public.reports r
join public.posts p on p.id = r.post_id
join public.profiles author on author.id = p.author_id
join public.profiles reporter on reporter.id = r.reporter_id
order by r.created_at desc;
