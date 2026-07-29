import { Wordmark } from "@/components/Wordmark";

// Route-level not-found: the app-level one (app/not-found.tsx) has
// event-specific copy, which would be wrong for a Q&A link that
// doesn't point at anyone.
export default function QaShareNotFound() {
  return (
    <main className="min-h-screen flex flex-col items-center justify-center gap-4 px-6 text-center">
      <Wordmark size={28} color="var(--color-text)" />
      <p className="text-[var(--color-text-secondary)] text-sm max-w-[280px]">
        This Q&amp;A link doesn&rsquo;t point at anyone on Kuo.
      </p>
    </main>
  );
}
