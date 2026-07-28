// Exact send time for a chat bubble (e.g. "3:45 PM") — unlike a feed
// post's relative age, a message's timestamp inside a scrolling
// history reads better as a fixed clock time, same as WhatsApp/iMessage.
export function formatClockTime(isoDate: string): string {
  return new Date(isoDate).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}

// An event's start time, e.g. "Sat, Jan 24 · 6:00 PM" — a fixed
// calendar date/time rather than a relative age, since "in 3 days"
// stops being useful the moment you actually need to know when to
// show up.
export function formatEventDateTime(isoDate: string): string {
  const date = new Date(isoDate);
  const datePart = date.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
  const timePart = date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  return `${datePart} · ${timePart}`;
}

// Just the time (e.g. "6:00 PM – 8:00 PM") for use inside an event
// card grouped under a day-section header — the day itself is already
// established by the header, so repeating the full date on every card
// in that section would be redundant.
export function formatEventTimeRange(startIso: string, endIso: string | null): string {
  const start = new Date(startIso);
  const startPart = start.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  if (!endIso) return startPart;
  const end = new Date(endIso);
  const endPart = end.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  return `${startPart} – ${endPart}`;
}

export function formatRelativeTime(isoDate: string): string {
  const diffMs = Date.now() - new Date(isoDate).getTime();
  const minutes = Math.floor(diffMs / 60_000);

  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes}m`;

  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;

  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d`;

  const weeks = Math.floor(days / 7);
  return `${weeks}w`;
}

// The precise moment behind a relative-time label like "2h" or "3d" —
// shown when a user taps that label (see useRelativeTime), since
// "2h" alone can't answer "wait, what time actually was that".
export function formatExactTimestamp(isoDate: string): string {
  const date = new Date(isoDate);
  const now = new Date();
  const timePart = date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });

  if (date.toDateString() === now.toDateString()) return `Today at ${timePart}`;

  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (date.toDateString() === yesterday.toDateString()) return `Yesterday at ${timePart}`;

  const datePart = date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: date.getFullYear() !== now.getFullYear() ? 'numeric' : undefined,
  });
  return `${datePart} at ${timePart}`;
}
