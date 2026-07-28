"use client";

import { useState, useTransition } from "react";

import { addModerator, findUserIdByEmail } from "@/lib/actions";

export function AddModeratorForm() {
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<"owner" | "moderator">("moderator");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function submit() {
    setError(null);
    startTransition(async () => {
      try {
        const userId = await findUserIdByEmail(email.trim());
        if (!userId) {
          setError("No Kuo account with that email.");
          return;
        }
        await addModerator(userId, role);
        setEmail("");
      } catch (e) {
        setError(e instanceof Error ? e.message : "Something went wrong");
      }
    });
  }

  return (
    <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-4 flex flex-wrap items-center gap-2">
      <input
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        type="email"
        placeholder="Email of the Kuo account to add"
        className="flex-1 min-w-48 rounded-lg border border-[var(--color-border)] px-2 py-1.5 text-sm"
      />
      <select
        value={role}
        onChange={(e) => setRole(e.target.value as "owner" | "moderator")}
        className="rounded-lg border border-[var(--color-border)] px-2 py-1.5 text-sm">
        <option value="moderator">Moderator</option>
        <option value="owner">Owner</option>
      </select>
      <button
        type="button"
        disabled={isPending || !email.trim()}
        onClick={submit}
        className="text-sm font-bold px-3 py-1.5 rounded-full bg-[var(--color-accent)] text-[var(--color-accent-text)] disabled:opacity-40">
        Add
      </button>
      {error ? <p className="text-sm text-[var(--color-danger)] w-full">{error}</p> : null}
    </div>
  );
}
