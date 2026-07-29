"use client";

import { useState, useTransition } from "react";

import { setSpotlight } from "@/lib/actions";

export function SpotlightForm() {
  const [postId, setPostId] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function submit() {
    const trimmed = postId.trim();
    if (!trimmed) return;
    setError(null);
    startTransition(async () => {
      try {
        await setSpotlight(trimmed, true, reason.trim() || null);
        setPostId("");
        setReason("");
      } catch (e) {
        setError(e instanceof Error ? e.message : "Something went wrong");
      }
    });
  }

  return (
    <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-4 flex flex-col gap-3">
      <div className="flex gap-2">
        <input
          value={postId}
          onChange={(e) => setPostId(e.target.value)}
          placeholder="Post ID (uuid)"
          className="flex-1 text-sm rounded-lg border border-[var(--color-border)] bg-transparent px-3 py-2"
        />
        <input
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="Reason (optional, goes to audit log)"
          className="flex-1 text-sm rounded-lg border border-[var(--color-border)] bg-transparent px-3 py-2"
        />
        <button
          type="button"
          disabled={isPending || !postId.trim()}
          onClick={submit}
          className="text-xs font-bold px-4 py-2 rounded-full bg-[var(--color-accent)] text-[var(--color-accent-text)] disabled:opacity-40 shrink-0">
          Spotlight
        </button>
      </div>
      {error ? <p className="text-xs text-[var(--color-danger)]">{error}</p> : null}
    </div>
  );
}
