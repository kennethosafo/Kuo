import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';

import type { TimetableEntry } from '@/types/database';

// Local weekly class reminders, scheduled 15 minutes before each
// timetable entry starts. Same defensive posture as src/lib/push.ts:
// reminders are a nice-to-have layered over the timetable screen, so
// every failure mode — simulator, denied permission, a scheduling
// error — is a silent no-op with a console.warn, never something a
// timetable edit should fail over. Unlike push, nothing here talks to
// a server; these are purely on-device local notifications.
//
// All locally-scheduled notifications in the app ARE class reminders
// (remote push needs no local scheduling), so rescheduling is a plain
// cancel-everything-then-rebook instead of identifier bookkeeping —
// if another local notification type ever ships, this must switch to
// tracking its own identifiers.

const REMINDER_MINUTES_BEFORE = 15;

// timetable_entries.start_time round-trips from Postgres as
// 'HH:MM:SS'; anything else is treated as unschedulable and skipped.
function parseStartTime(value: string): { hour: number; minute: number } | null {
  const match = /^(\d{2}):(\d{2})/.exec(value);
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour > 23 || minute > 59) return null;
  return { hour, minute };
}

// expo-notifications' weekly trigger counts weekday 1 = Sunday … 7 =
// Saturday, while timetable_entries.day_of_week is 0 = Monday … 6 =
// Sunday (see 0099_student_tools.sql) — this is the offset between the
// two conventions.
function toExpoWeekday(dayOfWeek: number): number {
  return ((dayOfWeek + 1) % 7) + 1;
}

// Cancels every scheduled class reminder and rebooks from the given
// entries — called by the timetable hook after any mutation settles,
// so the schedule always mirrors the stored timetable exactly.
export async function rescheduleClassReminders(entries: TimetableEntry[]): Promise<void> {
  if (!Device.isDevice) return;

  try {
    const { status: existing } = await Notifications.getPermissionsAsync();
    const status = existing === 'granted' ? existing : (await Notifications.requestPermissionsAsync()).status;
    if (status !== 'granted') return;

    await Notifications.cancelAllScheduledNotificationsAsync();

    for (const entry of entries) {
      const start = parseStartTime(entry.start_time);
      if (!start) continue;

      // 15 minutes before the start can roll into the previous day
      // (a 00:10 class reminds at 23:55 the night before).
      let totalMinutes = start.hour * 60 + start.minute - REMINDER_MINUTES_BEFORE;
      let day = entry.day_of_week;
      if (totalMinutes < 0) {
        totalMinutes += 24 * 60;
        day = (day + 6) % 7;
      }

      await Notifications.scheduleNotificationAsync({
        content: {
          title: `${entry.course_name} in ${REMINDER_MINUTES_BEFORE} minutes`,
          body: entry.location ? `Heads up — ${entry.location}` : 'Time to head to class',
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.WEEKLY,
          weekday: toExpoWeekday(day),
          hour: Math.floor(totalMinutes / 60),
          minute: totalMinutes % 60,
        },
      });
    }
  } catch (err) {
    // Denied mid-flow, simulator quirks, etc. — never fatal.
    console.warn('Could not reschedule class reminders', err);
  }
}
