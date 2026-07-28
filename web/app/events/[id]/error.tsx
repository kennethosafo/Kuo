"use client";

import { Wordmark } from "@/components/Wordmark";
import { TicketIcon } from "@/components/icons";

// Shown when loading the event fails (e.g. Supabase unreachable) —
// distinct from not-found.tsx, which is only for events that genuinely
// don't exist.
export default function EventShareError({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="min-h-screen flex flex-col items-center justify-center gap-4 px-6 text-center">
      <Wordmark size={28} color="var(--color-text)" />
      <div className="w-14 h-14 rounded-full bg-[var(--color-surface-selected)] flex items-center justify-center">
        <TicketIcon size={24} color="var(--color-text-secondary)" />
      </div>
      <p className="text-[var(--color-text-secondary)] text-sm max-w-[280px]">
        We couldn&rsquo;t load this event right now. Please try again in a moment.
      </p>
      <button
        onClick={reset}
        className="rounded-full bg-[var(--color-accent)] text-[var(--color-accent-text)] font-bold px-6 py-2.5 text-[15px]"
      >
        Try again
      </button>
    </main>
  );
}
