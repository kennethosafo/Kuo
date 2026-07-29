import { supabase } from '@/lib/supabase';
import type { TimetableEntryColor } from '@/types/database';

// Class timetable data layer + the fixed color set.
//
// timetable_entries stores a color NAME, not a hex (see
// 0099_student_tools.sql): the hexes below are a rendering detail the
// palette can refresh without touching stored data. The NAME SET must
// stay in sync with the table's CHECK constraint — exactly the
// story-reactions arrangement (0085_story_reactions.sql ↔
// src/lib/story-reactions.ts), where changing one without the other
// breaks inserts at runtime.
export const TIMETABLE_COLORS: { value: TimetableEntryColor; hex: string }[] = [
  { value: 'blue', hex: '#6FB7E9' },
  { value: 'green', hex: '#7FAE8C' },
  { value: 'purple', hex: '#9D8CD6' },
  { value: 'orange', hex: '#D8A857' },
  { value: 'pink', hex: '#D98CB3' },
  { value: 'teal', hex: '#5FB3B3' },
  { value: 'gray', hex: '#9B978F' },
];

export function timetableColorHex(color: string): string {
  return TIMETABLE_COLORS.find((c) => c.value === color)?.hex ?? TIMETABLE_COLORS[0].hex;
}

// day_of_week is 0 = Monday … 6 = Sunday (0099) — the order these
// labels render in the day tabs.
export const WEEKDAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;

export interface TimetableEntryInput {
  course_name: string;
  day_of_week: number;
  // Postgres `time` columns round-trip as 'HH:MM:SS'; the client only
  // ever sets minute precision.
  start_time: string;
  end_time: string;
  location: string | null;
  color: TimetableEntryColor;
}

export function getTimetableEntries() {
  return supabase
    .from('timetable_entries')
    .select('*')
    .order('day_of_week', { ascending: true })
    .order('start_time', { ascending: true });
}

export function addTimetableEntry(userId: string, input: TimetableEntryInput) {
  return supabase.from('timetable_entries').insert({
    user_id: userId,
    course_name: input.course_name.trim(),
    day_of_week: input.day_of_week,
    start_time: input.start_time,
    end_time: input.end_time,
    location: input.location?.trim() ? input.location.trim() : null,
    color: input.color,
  });
}

export function updateTimetableEntry(entryId: string, input: TimetableEntryInput) {
  return supabase
    .from('timetable_entries')
    .update({
      course_name: input.course_name.trim(),
      day_of_week: input.day_of_week,
      start_time: input.start_time,
      end_time: input.end_time,
      location: input.location?.trim() ? input.location.trim() : null,
      color: input.color,
    })
    .eq('id', entryId);
}

export function removeTimetableEntry(entryId: string) {
  return supabase.from('timetable_entries').delete().eq('id', entryId);
}
