-- Kuo: student utility tools — a GPA calculator and a class timetable.
--
-- Both are personal utilities, not social surfaces: nothing here is
-- ever visible to anyone but the owner, so the security posture is the
-- plain "full CRUD on your own rows only" one muted_phrases and
-- notification_mutes have had — own-row select/insert/update/delete
-- policies, no views, no RPCs. Inserts are ban-checked with
-- current_user_is_banned() like every other write path (a banned
-- account shouldn't keep quietly accumulating rows anywhere).
--
-- The interesting design decision is profiles.grading_system: Ghana
-- runs two grading realities — UG-style 4.0 GPA (letter grades mapped
-- to points) and KNUST-style CWA (percentage marks, credit-weighted).
-- The DATABASE stays system-agnostic: gpa_courses.grade is free text
-- ('B+' under gpa4, '72' under cwa) and no grade math happens
-- server-side. The column just records which system the user's GPA
-- screen should open in; all conversion lives client-side in
-- src/lib/gpa.ts, and the letter→point map is duplicated below so the
-- client copy and this comment can't silently drift.
--
-- gpa4 letter → point map (UG-style): A=4.0, B+=3.5, B=3.0, C+=2.5,
-- C=2.0, D+=1.5, D=1.0, F=0. CWA needs no map: the grade text parses
-- as a 0–100 percentage and courses average credit-weighted.
--
-- Run after 0098_anonymous_qa.sql.

-- ============================================================
-- 1. public.gpa_courses — one row per course the user tracks
-- ============================================================
-- Deliberately NO grading-system column on the row: the same course
-- list must survive the user toggling profiles.grading_system (a
-- KNUST student cross-checking their UG-style GPA, say), so a row
-- stores the raw grade text and the client re-interprets it under
-- whichever system is active. Grades that don't parse under the
-- active system are simply excluded from the average client-side.
create table public.gpa_courses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 80),
  -- numeric, not smallint: Ghanaian courses commonly carry fractional
  -- credit loads (1.5, 2.5), and the cap is generous rather than tight
  -- so an unusual programme never hits a false wall.
  credit_hours numeric not null check (credit_hours > 0 and credit_hours <= 30),
  -- System-agnostic by design (see header): a letter ('A', 'B+', ...)
  -- under gpa4, a numeric score ('72') under cwa. 10 chars covers both
  -- with room; interpretation is the client's job.
  grade text not null check (char_length(grade) between 1 and 10),
  -- Free-text label ('Semester 1', 'Year 2 Sem 1', 'Resit') rather
  -- than an enum — institutions name these differently and grouping
  -- is purely presentational.
  semester text not null default 'Semester 1' check (char_length(semester) between 1 and 40),
  created_at timestamptz not null default now()
);

create index gpa_courses_user_id_idx on public.gpa_courses (user_id);

alter table public.gpa_courses enable row level security;

-- config.toml no longer auto-exposes new public tables to the Data
-- API roles (see 0097), so the grants are explicit.
grant select, insert, update, delete on public.gpa_courses to authenticated;

create policy "gpa_courses_select_own" on public.gpa_courses
  for select using (user_id = auth.uid());

create policy "gpa_courses_insert_own" on public.gpa_courses
  for insert with check (
    user_id = auth.uid()
    and not public.current_user_is_banned()
  );

create policy "gpa_courses_update_own" on public.gpa_courses
  for update using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy "gpa_courses_delete_own" on public.gpa_courses
  for delete using (user_id = auth.uid());

-- ============================================================
-- 2. public.timetable_entries — one row per weekly class meeting
-- ============================================================
create table public.timetable_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  course_name text not null check (char_length(trim(course_name)) between 1 and 80),
  -- 0 = Monday … 6 = Sunday (ISO-ish weekday order, matching how the
  -- client's day tabs render). expo-notifications' weekly trigger
  -- counts 1 = Sunday, so the client adds the offset when scheduling
  -- class reminders — see src/lib/class-reminders.ts.
  day_of_week smallint not null check (day_of_week between 0 and 6),
  start_time time not null,
  end_time time not null check (end_time > start_time),
  location text check (location is null or char_length(location) between 1 and 80),
  -- A NAME from a small fixed set the client defines, not a hex value
  -- — the client maps each name to a theme-aware swatch, so stored
  -- data survives palette refreshes. The set (blue, green, purple,
  -- orange, pink, teal, gray) must stay in sync with
  -- TIMETABLE_COLORS in src/lib/timetable.ts, exactly the way the
  -- reactions emoji set is mirrored between 0085_story_reactions.sql
  -- and src/lib/story-reactions.ts.
  color text not null default 'blue'
    check (color in ('blue', 'green', 'purple', 'orange', 'pink', 'teal', 'gray')),
  created_at timestamptz not null default now()
);

create index timetable_entries_user_day_idx on public.timetable_entries (user_id, day_of_week);

alter table public.timetable_entries enable row level security;

grant select, insert, update, delete on public.timetable_entries to authenticated;

create policy "timetable_entries_select_own" on public.timetable_entries
  for select using (user_id = auth.uid());

create policy "timetable_entries_insert_own" on public.timetable_entries
  for insert with check (
    user_id = auth.uid()
    and not public.current_user_is_banned()
  );

create policy "timetable_entries_update_own" on public.timetable_entries
  for update using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy "timetable_entries_delete_own" on public.timetable_entries
  for delete using (user_id = auth.uid());

-- ============================================================
-- 3. profiles.grading_system — which calculator the GPA screen opens
-- ============================================================
-- 'gpa4' = UG-style 4.0 GPA (letter grades → points, credit-weighted),
-- 'cwa' = KNUST-style CWA (0–100 percentage marks, credit-weighted).
-- A plain column, not a view/RPC: the existing profiles self-update
-- path (hidden_categories, push_muted_types) covers writes, and own-
-- row select already covers reads. Default 'gpa4' because the 4.0
-- scale is the more widely recognized of the two.
alter table public.profiles
  add column grading_system text not null default 'gpa4'
    check (grading_system in ('gpa4', 'cwa'));
