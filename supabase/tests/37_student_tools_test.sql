-- Student tools (0099): gpa_courses and timetable_entries are
-- personal-utility tables with plain own-row CRUD (nothing is visible
-- to anyone but the owner), ban-checked inserts, and check constraints
-- carrying the data-shape rules (credit range, end-after-start, the
-- fixed color set, the grading_system domain).
begin;
select plan(21);

insert into auth.users (id) values
  ('aa370000-0000-0000-0000-000000000001'),
  ('aa370000-0000-0000-0000-000000000002'),
  ('aa370000-0000-0000-0000-000000000003');
insert into public.profiles (id, full_name, year_level, school, is_official, banned_at) values
  ('aa370000-0000-0000-0000-000000000001', 'Owner One', 'Year 2', 'Test University', false, null),
  ('aa370000-0000-0000-0000-000000000002', 'Other Two', 'Year 1', 'Test University', false, null),
  ('aa370000-0000-0000-0000-000000000003', 'Banned Three', 'Year 3', 'Test University', false, now());

select set_config('request.jwt.claim.sub', 'aa370000-0000-0000-0000-000000000001', true);
select set_config('request.jwt.claim.role', 'authenticated', true);
set local role authenticated;

-- ---------- gpa_courses: own-row CRUD ----------

select lives_ok(
  $$insert into public.gpa_courses (id, user_id, name, credit_hours, grade, semester)
    values ('aa370000-0000-0000-0000-00000000000a',
            'aa370000-0000-0000-0000-000000000001',
            'UGRC 150 Critical Thinking', 3, 'B+', 'Semester 1')$$,
  'a user can add their own GPA course'
);

select is(
  (select grade from public.gpa_courses where id = 'aa370000-0000-0000-0000-00000000000a'),
  'B+',
  'a user can read their own GPA course'
);

select lives_ok(
  $$update public.gpa_courses set grade = 'A'
    where id = 'aa370000-0000-0000-0000-00000000000a'$$,
  'a user can update their own GPA course'
);

select set_config('request.jwt.claim.sub', 'aa370000-0000-0000-0000-000000000002', true);
select is(
  (select count(*)::int from public.gpa_courses),
  0,
  'another user sees zero GPA courses'
);

select throws_ok(
  $$insert into public.gpa_courses (user_id, name, credit_hours, grade)
    values ('aa370000-0000-0000-0000-000000000001', 'spoofed', 3, 'A')$$,
  null, null, 'a user cannot add a GPA course under someone else''s user_id'
);

select set_config('request.jwt.claim.sub', 'aa370000-0000-0000-0000-000000000003', true);
select throws_ok(
  $$insert into public.gpa_courses (user_id, name, credit_hours, grade)
    values ('aa370000-0000-0000-0000-000000000003', 'ban evasion', 3, 'A')$$,
  null, null, 'a banned user cannot add GPA courses'
);

select set_config('request.jwt.claim.sub', 'aa370000-0000-0000-0000-000000000001', true);
select throws_ok(
  $$insert into public.gpa_courses (user_id, name, credit_hours, grade)
    values ('aa370000-0000-0000-0000-000000000001', 'no credits', 0, 'A')$$,
  null, null, 'credit_hours of 0 is rejected'
);

select throws_ok(
  $$insert into public.gpa_courses (user_id, name, credit_hours, grade)
    values ('aa370000-0000-0000-0000-000000000001', 'too many credits', 31, 'A')$$,
  null, null, 'credit_hours above 30 is rejected'
);

select lives_ok(
  $$delete from public.gpa_courses where id = 'aa370000-0000-0000-0000-00000000000a'$$,
  'a user can delete their own GPA course'
);

-- ---------- timetable_entries: own-row CRUD + shape checks ----------

select lives_ok(
  $$insert into public.timetable_entries (id, user_id, course_name, day_of_week, start_time, end_time, location, color)
    values ('aa370000-0000-0000-0000-00000000000b',
            'aa370000-0000-0000-0000-000000000001',
            'MATH 121 Calculus', 0, '08:00', '09:30', 'N Block NB2', 'purple')$$,
  'a user can add their own timetable entry'
);

select is(
  (select course_name from public.timetable_entries where id = 'aa370000-0000-0000-0000-00000000000b'),
  'MATH 121 Calculus',
  'a user can read their own timetable entry'
);

select lives_ok(
  $$update public.timetable_entries set location = 'JQB 19'
    where id = 'aa370000-0000-0000-0000-00000000000b'$$,
  'a user can update their own timetable entry'
);

select set_config('request.jwt.claim.sub', 'aa370000-0000-0000-0000-000000000002', true);
select is(
  (select count(*)::int from public.timetable_entries),
  0,
  'another user sees zero timetable entries'
);

select throws_ok(
  $$insert into public.timetable_entries (user_id, course_name, day_of_week, start_time, end_time)
    values ('aa370000-0000-0000-0000-000000000001', 'spoofed', 1, '10:00', '11:00')$$,
  null, null, 'a user cannot add a timetable entry under someone else''s user_id'
);

select set_config('request.jwt.claim.sub', 'aa370000-0000-0000-0000-000000000003', true);
select throws_ok(
  $$insert into public.timetable_entries (user_id, course_name, day_of_week, start_time, end_time)
    values ('aa370000-0000-0000-0000-000000000003', 'ban evasion', 1, '10:00', '11:00')$$,
  null, null, 'a banned user cannot add timetable entries'
);

select set_config('request.jwt.claim.sub', 'aa370000-0000-0000-0000-000000000001', true);
select throws_ok(
  $$insert into public.timetable_entries (user_id, course_name, day_of_week, start_time, end_time)
    values ('aa370000-0000-0000-0000-000000000001', 'backwards', 1, '11:00', '10:00')$$,
  null, null, 'an entry ending before it starts is rejected'
);

select throws_ok(
  $$insert into public.timetable_entries (user_id, course_name, day_of_week, start_time, end_time, color)
    values ('aa370000-0000-0000-0000-000000000001', 'wrong colour', 1, '10:00', '11:00', 'chartreuse')$$,
  null, null, 'a color outside the fixed set is rejected'
);

select lives_ok(
  $$delete from public.timetable_entries where id = 'aa370000-0000-0000-0000-00000000000b'$$,
  'a user can delete their own timetable entry'
);

-- ---------- profiles.grading_system ----------

select is(
  (select grading_system from public.profiles where id = 'aa370000-0000-0000-0000-000000000001'),
  'gpa4',
  'grading_system defaults to gpa4'
);

select lives_ok(
  $$update public.profiles set grading_system = 'cwa'
    where id = 'aa370000-0000-0000-0000-000000000001'$$,
  'a user can switch their grading system to cwa'
);

select throws_ok(
  $$update public.profiles set grading_system = 'gpa5'
    where id = 'aa370000-0000-0000-0000-000000000001'$$,
  null, null, 'a bogus grading system is rejected'
);

select * from finish();
rollback;
