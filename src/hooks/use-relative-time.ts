import { useEffect, useState } from 'react';

import { formatRelativeTime } from '@/lib/format-time';

// One shared 60s interval for however many timestamps are on screen at
// once (a whole feed's worth of PostCards, say), rather than one
// setInterval per card — every subscriber just re-renders (cheaply;
// formatRelativeTime is a pure, fast computation) when it fires. The
// timer itself only runs while at least one component actually needs
// it, and stops the moment the last one unmounts.
const listeners = new Set<() => void>();
let intervalId: ReturnType<typeof setInterval> | null = null;

function subscribe(onTick: () => void): () => void {
  listeners.add(onTick);
  if (!intervalId) {
    intervalId = setInterval(() => listeners.forEach((listener) => listener()), 60_000);
  }
  return () => {
    listeners.delete(onTick);
    if (listeners.size === 0 && intervalId) {
      clearInterval(intervalId);
      intervalId = null;
    }
  };
}

// A relative-time label ("Just now", "4m", "2h") that keeps itself
// current — without this, a post opened at "Just now" would silently
// stay wrong ("Just now" forever) for as long as the feed sits open,
// since nothing else would trigger a re-render for it.
export function useRelativeTime(isoDate: string): string {
  const [, setTick] = useState(0);

  useEffect(() => subscribe(() => setTick((n) => n + 1)), []);

  return formatRelativeTime(isoDate);
}
