-- Kuo: the daily prompt — one ordinary feed post per day authored by
-- the official Kuo account (0058's profiles.is_official, the same
-- source of truth send_welcome_dm uses; no new identity mechanism),
-- rotating through a seeded pool of campus prompts least-recently-used
-- first. It lands as a completely normal Kasa post (category
-- 'general', not anonymous, not spotlight, no community) — there is
-- deliberately NO client surface in this migration, because the feed
-- already renders it like anyone else's post.
--
-- Scheduling: pg_cron at 07:00 GMT daily (Ghana keeps GMT year-round —
-- no DST — so a fixed UTC cron is also a fixed local time). The
-- cron.schedule call is wrapped in an error-swallowing DO block so
-- `supabase db reset` can never hard-fail on an environment without a
-- working pg_cron; on such an environment the function still exists
-- and can be invoked by hand or an external scheduler. Production
-- scheduling is verified with: select * from cron.job;
--
-- Run after 0100_notes.sql.

-- ============================================================
-- 1. daily_prompts — the rotation pool. RLS enabled with NO policies
-- at all: there is no client read path (the app never lists prompts;
-- it only ever sees the finished post), and no client write path
-- either — the only writer is post_daily_prompt() below, a security
-- definer running as owner, which bypasses RLS. The prompts aren't
-- secret; there's simply nothing a client should be able to do here.
-- ============================================================
create table public.daily_prompts (
  id uuid primary key default gen_random_uuid(),
  content text not null unique check (char_length(trim(content)) between 1 and 200),
  -- null = never used; nulls sort FIRST in the picker below, so a
  -- fresh pool is fully exhausted before anything repeats.
  last_used_at timestamptz
);

alter table public.daily_prompts enable row level security;

-- ============================================================
-- 2. Seed pool — campus-flavored, a mix of confession-bait, fun, and
-- genuine discussion starters.
-- ============================================================
insert into public.daily_prompts (content) values
  ('Confess your worst exam-week habit.'),
  ('What''s the most overrated course on campus?'),
  ('Your hall''s unwritten rule that makes no sense — go.'),
  ('What''s a Ghanaian campus food combination you''ll defend with your life?'),
  ('Which lecturer''s catchphrase lives in your head rent-free?'),
  ('What''s the worst advice a freshman ever believed?'),
  ('Describe your semester so far using only a song title.'),
  ('What''s the most "this could only happen on our campus" thing you''ve witnessed?'),
  ('Waakye or jollof at 7am before lectures — defend your choice.'),
  ('What''s one thing your hall does better than every other hall?'),
  ('Confess: have you ever submitted an assignment at 23:59? What happened?'),
  ('What''s the funniest excuse you''ve heard for missing a lecture?'),
  ('If your department had a motto, what would it actually be?'),
  ('What''s a course everyone should take at least once, no matter their program?'),
  ('The library during exams: survival tips for a freshman?'),
  ('What''s the most underrated spot on campus to just chill?'),
  ('You get one campus rule abolished forever. Which one goes?'),
  ('What''s the biggest lie your senior told you in first year?'),
  ('Group work horror stories — name the behavior, not the person.'),
  ('What''s one skill university actually taught you that wasn''t in any syllabus?'),
  ('Trotro, Uber, or legedy to lectures — and why is it always legedy?'),
  ('What''s the best event that''s ever happened on this campus?'),
  ('If your GPA could talk right now, what would it say to you?'),
  ('What''s a small thing about campus life you''ll genuinely miss after graduating?'),
  ('Settle it: which hall has the best food, and what''s your evidence?');

-- ============================================================
-- 3. post_daily_prompt — pick the least-recently-used prompt (never-
-- used first) and post it as the official account.
--
-- The authorship mechanism: posts' BEFORE INSERT trigger
-- set_post_author_snapshot (0001, latest body 0088) unconditionally
-- stamps new.author_id := auth.uid(), and auth.uid() reads the
-- request.jwt.claim.sub setting. So before inserting, this function
-- sets that claim to the official account's id for the rest of the
-- transaction — the trigger then attributes the post to Kuo exactly
-- as if the account had posted it itself. It's the same
-- impersonation-via-claim trick the pgTAP suite uses everywhere (see
-- any test's set_config('request.jwt.claim.sub', ...)), applied
-- server-side. (The welcome DM hit this same trigger-stamping problem
-- in 0059 and solved it by disabling the trigger instead; for posts
-- the claim switch is cleaner because the snapshot columns —
-- display name, year level, avatar — should all be the official
-- account's real profile values anyway.)
--
-- SECURITY DEFINER so it can write posts and daily_prompts without
-- any table policy; it runs as the owner, whose role bypasses RLS.
-- Not granted to authenticated: the only intended caller is pg_cron
-- (as postgres). No-ops with a NOTICE when no official account exists
-- yet (a fresh local/CI database has none — see 0058's guarded
-- provisioning) or when the pool is empty.
-- ============================================================
create or replace function public.post_daily_prompt()
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  official_id uuid;
  prompt_row public.daily_prompts;
  new_post_id uuid;
begin
  select id into official_id from public.profiles where is_official = true limit 1;

  if official_id is null then
    raise notice 'post_daily_prompt: no official account exists yet, skipping';
    return null;
  end if;

  select * into prompt_row
  from public.daily_prompts
  order by last_used_at asc nulls first, id
  limit 1;

  if prompt_row.id is null then
    raise notice 'post_daily_prompt: no prompts seeded, skipping';
    return null;
  end if;

  -- See the header comment: make auth.uid() resolve to the official
  -- account so set_post_author_snapshot authors the post as Kuo.
  -- `true` = transaction-local, so the claim never leaks past this
  -- call's transaction.
  perform set_config('request.jwt.claim.sub', official_id::text, true);

  insert into public.posts (content, category, is_anonymous, is_spotlight, community_id)
  values (prompt_row.content, 'general', false, false, null)
  returning id into new_post_id;

  update public.daily_prompts set last_used_at = now() where id = prompt_row.id;

  return new_post_id;
end;
$$;

-- pg_cron (and the test suite, running as postgres) can still execute
-- it; clients cannot.
revoke execute on function public.post_daily_prompt() from public;

-- ============================================================
-- 4. Schedule: 07:00 GMT daily. pg_cron must be preloaded by the
-- Postgres image (shared_preload_libraries), so extension creation is
-- attempted directly — but the schedule call itself is guarded: if
-- cron isn't functional in this environment, the migration logs a
-- NOTICE and moves on rather than failing `supabase db reset`.
-- Verify on production with: select * from cron.job;
-- ============================================================
create extension if not exists pg_cron;

do $$
begin
  perform cron.schedule('kuo-daily-prompt', '0 7 * * *', 'select public.post_daily_prompt();');
exception
  when others then
    raise notice 'post_daily_prompt: pg_cron scheduling unavailable in this environment (%), skipping — schedule externally or via cron.job', sqlerrm;
end $$;
