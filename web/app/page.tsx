import Link from "next/link";
import { Wordmark } from "@/components/Wordmark";

// Root page — this project exists to serve /events/[id] share pages,
// not as a marketing site. A minimal branded landing rather than the
// create-next-app starter is enough for now.
export default function Home() {
  return (
    <main className="min-h-screen flex flex-col">
      <div className="flex-1 flex flex-col items-center justify-center gap-2">
        <Wordmark size={32} color="var(--color-text)" />
        <p className="text-[var(--color-text-secondary)] text-sm">Campus, all in one place.</p>
      </div>
      <footer className="flex justify-center gap-6 pb-6 text-sm text-[var(--color-text-secondary)]">
        <Link href="/privacy" className="underline underline-offset-2">
          Privacy
        </Link>
        <Link href="/terms" className="underline underline-offset-2">
          Terms
        </Link>
      </footer>
    </main>
  );
}
