"use client";

import { Wordmark } from "@/components/Wordmark";

// Shown when loading the Q&A profile fails (e.g. Supabase
// unreachable) — distinct from not-found.tsx, which is only for links
// that genuinely don't point at anyone.
export default function QaShareError({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="min-h-screen flex flex-col items-center justify-center gap-4 px-6 text-center">
      <Wordmark size={28} color="var(--color-text)" />
      <p className="text-[var(--color-text-secondary)] text-sm max-w-[280px]">
        We couldn&rsquo;t load this Q&amp;A link right now. Please try again in a moment.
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
