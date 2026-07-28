// Mirrors src/lib/format-time.ts's formatEventDateTime/formatEventTimeRange
// from the mobile app exactly, so the same event reads identically on
// the share page and in the app.
export function formatEventDateTime(startIso: string, endIso: string | null): string {
  // Pinned to Ghana's timezone — without this the formatting inherits
  // the server's TZ, which is only correct by luck.
  const timeZone = "Africa/Accra";
  const start = new Date(startIso);
  const datePart = start.toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    timeZone,
  });
  const startTime = start.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone });

  if (!endIso) return `${datePart} · ${startTime}`;

  const end = new Date(endIso);
  const endTime = end.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone });
  return `${datePart} · ${startTime} – ${endTime}`;
}
