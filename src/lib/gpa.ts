import { supabase } from '@/lib/supabase';
import type { Database, GpaCourse } from '@/types/database';

// GPA calculator data layer + grade math.
//
// gpa_courses rows are deliberately grading-SYSTEM-AGNOSTIC (see
// 0099_student_tools.sql): `grade` is free text — a letter ('B+')
// under gpa4, a numeric score ('72') under cwa — so the same course
// list survives the user toggling profiles.grading_system. All
// interpretation happens here, client-side, at computation time;
// grades that don't parse under the active system are excluded from
// the averages rather than failing the whole computation.
//
// computeGpa4/computeCwa are PURE functions (no imports, no I/O) so
// the math stays trivially testable — keep them that way.

// UG-style 4.0 letter → point map. Duplicated in
// 0099_student_tools.sql's header comment — if this ever changes,
// change the migration comment (and the screen copy) to match.
export const GPA4_LETTERS = ['A', 'B+', 'B', 'C+', 'C', 'D+', 'D', 'F'] as const;
export type Gpa4Letter = (typeof GPA4_LETTERS)[number];

export const GPA4_POINTS: Record<Gpa4Letter, number> = {
  A: 4.0,
  'B+': 3.5,
  B: 3.0,
  'C+': 2.5,
  C: 2.0,
  'D+': 1.5,
  D: 1.0,
  F: 0,
};

export interface GpaCourseInput {
  name: string;
  credit_hours: number;
  grade: string;
  semester: string;
}

export function getGpaCourses() {
  return supabase.from('gpa_courses').select('*').order('created_at', { ascending: true });
}

export function addGpaCourse(userId: string, input: GpaCourseInput) {
  return supabase.from('gpa_courses').insert({
    user_id: userId,
    name: input.name.trim(),
    credit_hours: input.credit_hours,
    grade: input.grade.trim(),
    semester: input.semester.trim() || 'Semester 1',
  });
}

export function updateGpaCourse(courseId: string, patch: Partial<GpaCourseInput>) {
  const update: Database['public']['Tables']['gpa_courses']['Update'] = {};
  if (patch.name !== undefined) update.name = patch.name.trim();
  if (patch.credit_hours !== undefined) update.credit_hours = patch.credit_hours;
  if (patch.grade !== undefined) update.grade = patch.grade.trim();
  if (patch.semester !== undefined) update.semester = patch.semester.trim() || 'Semester 1';
  return supabase.from('gpa_courses').update(update).eq('id', courseId);
}

export function removeGpaCourse(courseId: string) {
  return supabase.from('gpa_courses').delete().eq('id', courseId);
}

// ---------- pure computation (no dependencies below this line) ----------

export interface SemesterSummary {
  semester: string;
  // null when none of the semester's grades parse under the active
  // system (e.g. letter grades viewed under cwa) — the screen renders
  // a dash rather than a misleading 0.
  value: number | null;
  creditHours: number;
  courseCount: number;
}

export interface GpaSummary {
  // In first-seen order of the courses array, NOT alphabetical —
  // callers pass courses in created_at order, so semesters appear in
  // the order the user started tracking them.
  semesters: SemesterSummary[];
  cumulative: number | null;
  totalCredits: number;
}

function compute(
  courses: GpaCourse[],
  scoreFor: (grade: string) => number | null
): GpaSummary {
  const bySemester = new Map<string, { points: number; credits: number; courseCount: number }>();
  let totalPoints = 0;
  let totalCredits = 0;

  for (const course of courses) {
    const score = scoreFor(course.grade);
    if (score === null) continue;
    const credits = Number(course.credit_hours);
    if (!(credits > 0)) continue;

    const bucket = bySemester.get(course.semester) ?? { points: 0, credits: 0, courseCount: 0 };
    bucket.points += score * credits;
    bucket.credits += credits;
    bucket.courseCount += 1;
    bySemester.set(course.semester, bucket);
    totalPoints += score * credits;
    totalCredits += credits;
  }

  return {
    semesters: [...bySemester.entries()].map(([semester, bucket]) => ({
      semester,
      value: bucket.credits > 0 ? bucket.points / bucket.credits : null,
      creditHours: bucket.credits,
      courseCount: bucket.courseCount,
    })),
    cumulative: totalCredits > 0 ? totalPoints / totalCredits : null,
    totalCredits,
  };
}

function gpa4ScoreFor(grade: string): number | null {
  const letter = grade.trim().toUpperCase() as Gpa4Letter;
  return letter in GPA4_POINTS ? GPA4_POINTS[letter] : null;
}

function cwaScoreFor(grade: string): number | null {
  const score = Number(grade.trim());
  return Number.isFinite(score) && score >= 0 && score <= 100 ? score : null;
}

// UG-style 4.0 GPA: letters → points, credit-weighted, per semester
// plus cumulative.
export function computeGpa4(courses: GpaCourse[]): GpaSummary {
  return compute(courses, gpa4ScoreFor);
}

// KNUST-style CWA: the grade text parses as a 0–100 percentage mark,
// averaged credit-weighted (no point mapping involved).
export function computeCwa(courses: GpaCourse[]): GpaSummary {
  return compute(courses, cwaScoreFor);
}
