// Skeleton matching the Q&A card's layout (see page.tsx) so the share
// page doesn't jump around while the profile loads.
export default function QaShareLoading() {
  return (
    <main className="min-h-screen flex justify-center px-4 py-8 sm:py-12">
      <div className="w-full max-w-[480px]">
        <div className="rounded-[20px] bg-[var(--color-surface)] overflow-hidden shadow-[0_1px_6px_rgba(0,0,0,0.06)] animate-pulse">
          <div className="flex flex-col gap-3 px-5 py-8 items-center">
            <div className="h-7 w-16 rounded-full bg-[var(--color-surface-selected)]" />
            <div className="h-7 w-3/4 rounded bg-[var(--color-surface-selected)]" />
            <div className="h-4 w-2/3 rounded bg-[var(--color-surface-selected)]" />
            <div className="mt-2 h-12 w-full rounded-full bg-[var(--color-surface-selected)]" />
            <div className="h-4 w-1/2 rounded bg-[var(--color-surface-selected)]" />
          </div>
        </div>
      </div>
    </main>
  );
}
