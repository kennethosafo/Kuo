"use client";

import { useState, useTransition } from "react";

import { setSpotlight } from "@/lib/actions";
import type { Database } from "@/lib/supabase/types";

type SpotlightPost = Database["public"]["Functions"]["get_spotlight_posts"]["Returns"][number];

export function SpotlightPostRow({ post }: { post: SpotlightPost }) {
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function submitUnpin() {
    if (!window.confirm("Remove this post from Spotlight?")) return;
    setError(null);
    startTransition(async () => {
      try {
        await setSpotlight(post.id, false, null);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Something went wrong");
      }
    });
  }

  return (
    <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-4 flex items-start justify-between gap-3">
      <div className="flex flex-col gap-1 min-w-0">
        <p className="text-sm font-medium line-clamp-2">{post.content ?? "(no text)"}</p>
        <p className="text-xs text-[var(--color-text-secondary)]">
          {post.author_display_name ?? "Unknown author"} · {new Date(post.created_at).toLocaleString()} ·{" "}
          <span className="font-mono">{post.id.slice(0, 8)}…</span>
        </p>
        {error ? <p className="text-xs text-[var(--color-danger)]">{error}</p> : null}
      </div>
      <button
        type="button"
        disabled={isPending}
        onClick={submitUnpin}
        className="text-xs font-bold px-3 py-1.5 rounded-full border border-[var(--color-border)] disabled:opacity-40 shrink-0">
        Unpin
      </button>
    </div>
  );
}
