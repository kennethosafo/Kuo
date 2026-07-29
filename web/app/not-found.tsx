import { Wordmark } from "@/components/Wordmark";

export default function NotFound() {
  return (
    <main className="min-h-screen flex flex-col items-center justify-center gap-4 px-6 text-center">
      <Wordmark size={28} color="var(--color-text)" />
      <div className="w-14 h-14 rounded-full bg-[var(--color-surface-selected)] flex items-center justify-center text-2xl">
        🧭
      </div>
      <p className="text-[var(--color-text-secondary)] text-sm max-w-[280px]">
        This page doesn&rsquo;t exist, or the link is no longer available.
      </p>
    </main>
  );
}
