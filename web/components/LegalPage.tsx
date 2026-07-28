import Link from "next/link";
import type { ReactNode } from "react";
import { Wordmark } from "./Wordmark";

// Shared shell for the /privacy and /terms pages — same max-w-480 card
// language as the event share pages, just with prose instead of media.
export function LegalPage({
  title,
  lastUpdated,
  children,
}: {
  title: string;
  lastUpdated: string;
  children: ReactNode;
}) {
  return (
    <main className="min-h-screen flex justify-center px-4 py-8 sm:py-12">
      <div className="w-full max-w-[480px]">
        <div className="rounded-[20px] bg-[var(--color-surface)] shadow-[0_1px_6px_rgba(0,0,0,0.06)] px-6 py-8 flex flex-col gap-6">
          <Link href="/" aria-label="Kuo home">
            <Wordmark size={24} color="var(--color-text)" />
          </Link>

          <header className="flex flex-col gap-1">
            <h1 className="text-2xl font-semibold text-[var(--color-text)]">{title}</h1>
            <p className="text-sm text-[var(--color-text-secondary)]">Last updated: {lastUpdated}</p>
          </header>

          <div className="flex flex-col gap-6 text-[15px] leading-relaxed text-[var(--color-text)]">
            {children}
          </div>

          <footer className="flex gap-5 pt-2 border-t border-[var(--color-border)] text-sm text-[var(--color-text-secondary)]">
            <Link href="/" className="underline underline-offset-2">
              Home
            </Link>
            <Link href="/privacy" className="underline underline-offset-2">
              Privacy Policy
            </Link>
            <Link href="/terms" className="underline underline-offset-2">
              Terms of Service
            </Link>
          </footer>
        </div>
      </div>
    </main>
  );
}

export function LegalSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-base font-semibold">{title}</h2>
      {children}
    </section>
  );
}
