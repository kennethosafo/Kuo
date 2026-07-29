import Link from "next/link";

import { signOut } from "@/lib/actions";
import type { AdminSession } from "@/lib/dal";

export function Nav({ session }: { session: AdminSession }) {
  return (
    <nav className="border-b border-[var(--color-border)] bg-[var(--color-surface)]">
      <div className="max-w-5xl mx-auto px-6 py-3 flex items-center gap-6">
        <span className="font-bold text-sm">Kuo Admin</span>
        <Link href="/reports" className="text-sm text-[var(--color-text-secondary)] hover:text-[var(--color-text)]">
          Reports
        </Link>
        <Link href="/growth" className="text-sm text-[var(--color-text-secondary)] hover:text-[var(--color-text)]">
          Growth
        </Link>
        <Link href="/banned" className="text-sm text-[var(--color-text-secondary)] hover:text-[var(--color-text)]">
          Banned
        </Link>
        <Link href="/spotlight" className="text-sm text-[var(--color-text-secondary)] hover:text-[var(--color-text)]">
          Spotlight
        </Link>
        {session.role === "owner" ? (
          <Link
            href="/moderators"
            className="text-sm text-[var(--color-text-secondary)] hover:text-[var(--color-text)]">
            Moderators
          </Link>
        ) : null}
        <Link
          href="/audit-log"
          className="text-sm text-[var(--color-text-secondary)] hover:text-[var(--color-text)]">
          Audit log
        </Link>
        <form action={signOut} className="ml-auto">
          <button type="submit" className="text-sm text-[var(--color-text-secondary)] hover:text-[var(--color-text)]">
            Sign out
          </button>
        </form>
      </div>
    </nav>
  );
}
