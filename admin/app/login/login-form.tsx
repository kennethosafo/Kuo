"use client";

import { useActionState } from "react";
import { useSearchParams } from "next/navigation";

import { signIn } from "@/lib/actions";

export function LoginForm() {
  const [error, action, pending] = useActionState(signIn, null);
  const searchParams = useSearchParams();
  const notAdmin = searchParams.get("error") === "not_admin";

  return (
    <form action={action} className="w-full max-w-sm flex flex-col gap-4">
      <h1 className="text-lg font-bold text-center">Kuo Admin</h1>
      <p className="text-sm text-[var(--color-text-secondary)] text-center">
        Sign in with your Kuo account. Only admin-listed accounts can reach anything past this page.
      </p>

      {notAdmin ? (
        <p className="text-sm text-[var(--color-danger)] text-center">That account isn&apos;t on the admin list.</p>
      ) : null}
      {error ? <p className="text-sm text-[var(--color-danger)] text-center">{error}</p> : null}

      <input
        name="email"
        type="email"
        placeholder="Email"
        required
        className="rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-2 text-sm"
      />
      <input
        name="password"
        type="password"
        placeholder="Password"
        required
        className="rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-2 text-sm"
      />
      <button
        type="submit"
        disabled={pending}
        className="rounded-full bg-[var(--color-accent)] text-[var(--color-accent-text)] font-bold py-2.5 text-sm disabled:opacity-50">
        {pending ? "Signing in…" : "Sign in"}
      </button>
    </form>
  );
}
