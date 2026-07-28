import type { Event } from '@/types/database';

export interface EventDayGroup {
  key: string;
  label: string;
  isToday: boolean;
  events: Event[];
}

function startOfDay(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

function dayLabel(date: Date, today: Date): string {
  const diffDays = Math.round((startOfDay(date) - startOfDay(today)) / 86_400_000);
  if (diffDays === 0) return 'Today';
  if (diffDays === 1) return 'Tomorrow';
  return date.toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' });
}

// Groups already-upcoming events (use-events.ts's own query filters out
// anything finished) by calendar day, sorted chronologically. Days with
// nothing happening simply produce no group — there's no "Wednesday:
// nothing planned" placeholder to render, same as any real event
// listing wouldn't show empty days.
export function groupEventsByDay(events: Event[]): EventDayGroup[] {
  const today = new Date();
  const sorted = [...events].sort((a, b) => new Date(a.start_time).getTime() - new Date(b.start_time).getTime());

  const groups: EventDayGroup[] = [];
  const byKey = new Map<string, EventDayGroup>();

  for (const event of sorted) {
    const date = new Date(event.start_time);
    const key = date.toDateString();
    let group = byKey.get(key);
    if (!group) {
      group = { key, label: dayLabel(date, today), isToday: startOfDay(date) === startOfDay(today), events: [] };
      byKey.set(key, group);
      groups.push(group);
    }
    group.events.push(event);
  }

  return groups;
}

// "Happening now or today" — either already in progress (has an
// explicit end_time that hasn't passed yet; an event with no end_time
// is never treated as "in progress" past its start, since there's no
// way to know how long it runs) or simply scheduled for later today.
// This is what feeds the highlight section at the top of the screen —
// deliberately not exclusive with the day-grouped list below it, which
// still shows every upcoming event including today's in its normal
// chronological place.
export function isHappeningNowOrToday(event: Event, now: Date = new Date()): boolean {
  const start = new Date(event.start_time);
  const end = event.end_time ? new Date(event.end_time) : null;
  const isToday = startOfDay(start) === startOfDay(now);
  const isInProgress = start <= now && !!end && end >= now;
  return isToday || isInProgress;
}
