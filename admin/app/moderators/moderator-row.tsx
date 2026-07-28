"use client";

import { useState, useTransition } from "react";

import { removeModerator } from "@/lib/actions";

export function ModeratorRow({
  admin,
  isSelf,
  ownerCount,
}: {
  admin: { id: string; full_name: string; role: string; created_at: string };
  isSelf: boolean;
  ownerCount: number;
}) {
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  // The RPC would reject both of these anyway (self-removal of the
  // last owner, and removing the last remaining owner) — don't show a
  // button that's guaranteed to fail.
  const isLastOwner = admin.role === "owner" && ownerCount <= 1;
  const canRemove = !isSelf && !isLastOwner;

  function submitRemoval() {
    if (!window.confirm(`Remove ${admin.full_name} as ${admin.role}?`)) return;
    setError(null);
    startTransition(async () => {
      try {
        await removeModerator(admin.id);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Something went wrong");
      }
    });
  }

  return (
    <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-4 flex items-center justify-between gap-3">
      <div>
        <p className="text-sm font-medium">
          {admin.full_name} {isSelf ? "(you)" : ""}
        </p>
        <p className="text-xs text-[var(--color-text-secondary)]">
          {admin.role} · since {new Date(admin.created_at).toLocaleDateString()}
        </p>
        {error ? <p className="text-xs text-[var(--color-danger)]">{error}</p> : null}
      </div>
      {canRemove ? (
        <button
          type="button"
          disabled={isPending}
          onClick={submitRemoval}
          className="text-xs font-bold px-3 py-1.5 rounded-full border border-[var(--color-danger)] text-[var(--color-danger)] disabled:opacity-40">
          Remove
        </button>
      ) : null}
    </div>
  );
}
