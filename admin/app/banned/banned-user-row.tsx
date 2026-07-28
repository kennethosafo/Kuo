"use client";

import { useState, useTransition } from "react";

import { unbanUser } from "@/lib/actions";
import type { Database } from "@/lib/supabase/types";

type BannedUser = Database["public"]["Functions"]["get_banned_users"]["Returns"][number];

export function BannedUserRow({ user }: { user: BannedUser }) {
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function submitUnban() {
    if (!window.confirm(`Unban ${user.full_name}?`)) return;
    setError(null);
    startTransition(async () => {
      try {
        await unbanUser(user.id);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Something went wrong");
      }
    });
  }

  return (
    <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-4 flex items-start justify-between gap-3">
      <div className="flex flex-col gap-1">
        <p className="text-sm font-medium">{user.full_name}</p>
        <p className="text-xs text-[var(--color-text-secondary)]">
          {user.school} · banned {new Date(user.banned_at).toLocaleString()}
        </p>
        {user.ban_reason ? (
          <p className="text-xs text-[var(--color-text-secondary)]">Reason: {user.ban_reason}</p>
        ) : null}
        {error ? <p className="text-xs text-[var(--color-danger)]">{error}</p> : null}
      </div>
      <button
        type="button"
        disabled={isPending}
        onClick={submitUnban}
        className="text-xs font-bold px-3 py-1.5 rounded-full border border-[var(--color-border)] disabled:opacity-40 shrink-0">
        Unban
      </button>
    </div>
  );
}
