"use client";

import { useState, useTransition } from "react";

import { banUser, removeContent, unbanUser, updateReportStatus } from "@/lib/actions";
import type { Database } from "@/lib/supabase/types";

type Report = Database["public"]["Functions"]["get_reports_for_review"]["Returns"][number];

function targetLabel(r: Report): string {
  switch (r.target_type) {
    case "post":
      return r.post_content ? `Post: "${r.post_content.slice(0, 120)}"` : "Post (no text)";
    case "community":
      return `Kuo: ${r.community_name}`;
    case "kuo_message":
      return `Kuo message from ${r.kuo_message_sender_name}: "${(r.kuo_message_content ?? "").slice(0, 120)}"`;
    case "event":
      return `Event: ${r.event_title}`;
    case "user":
      return `User: ${r.reported_user_name}`;
  }
}

// The removable target types a report can point at, mapped to the id
// column carrying the target (reports never target comments directly,
// so admin_delete_comment has no button here).
function removableTarget(r: Report): { type: "post" | "kuo_message" | "event"; id: string; label: string } | null {
  if (r.target_type === "post" && r.post_id) return { type: "post", id: r.post_id, label: "Remove post" };
  if (r.target_type === "kuo_message" && r.kuo_message_id)
    return { type: "kuo_message", id: r.kuo_message_id, label: "Remove message" };
  if (r.target_type === "event" && r.event_id) return { type: "event", id: r.event_id, label: "Remove event" };
  return null;
}

const statusStyles: Record<string, string> = {
  pending: "bg-[var(--color-danger)]/15 text-[var(--color-danger)]",
  reviewed: "bg-[var(--color-accent)]/15 text-[var(--color-accent-text)]",
  dismissed: "bg-[var(--color-surface-selected)] text-[var(--color-text-secondary)]",
};

export function ReportRow({ report }: { report: Report }) {
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [banReason, setBanReason] = useState("");
  const [showBanInput, setShowBanInput] = useState(false);
  const [dismissReason, setDismissReason] = useState("");
  const [showDismissInput, setShowDismissInput] = useState(false);
  const [removalReason, setRemovalReason] = useState("");
  const [showRemovalInput, setShowRemovalInput] = useState(false);

  const banTargetUserId = report.reported_user_id ?? report.author_id;
  const removal = removableTarget(report);

  // Every action call goes through here so a rejected RPC surfaces its
  // message in the row instead of vanishing inside the transition.
  function run(action: () => Promise<void>) {
    setError(null);
    startTransition(async () => {
      try {
        await action();
      } catch (e) {
        setError(e instanceof Error ? e.message : "Something went wrong");
      }
    });
  }

  function markReviewed() {
    run(() => updateReportStatus(report.report_id, "reviewed", null));
  }

  function submitDismiss() {
    run(async () => {
      await updateReportStatus(report.report_id, "dismissed", dismissReason.trim() || null);
      setShowDismissInput(false);
      setDismissReason("");
    });
  }

  function submitBan() {
    if (!banTargetUserId || !banReason.trim()) return;
    run(async () => {
      await banUser(banTargetUserId, banReason.trim());
      setShowBanInput(false);
      setBanReason("");
    });
  }

  function submitUnban() {
    if (!banTargetUserId) return;
    if (!window.confirm(`Unban ${report.reported_user_name ?? report.author_name ?? "this user"}?`)) return;
    run(() => unbanUser(banTargetUserId));
  }

  function submitRemoval() {
    if (!removal) return;
    run(async () => {
      await removeContent(removal.type, removal.id, removalReason.trim() || null);
      setShowRemovalInput(false);
      setRemovalReason("");
    });
  }

  return (
    <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-4 flex flex-col gap-2">
      <div className="flex items-start justify-between gap-3">
        <p className="text-sm font-medium">{targetLabel(report)}</p>
        <div className="flex items-center gap-2 shrink-0">
          {report.target_user_banned ? (
            <span className="text-xs font-bold px-2 py-1 rounded-full bg-[var(--color-danger)] text-white">
              Banned
            </span>
          ) : null}
          <span className={`text-xs font-bold px-2 py-1 rounded-full ${statusStyles[report.status]}`}>
            {report.status}
          </span>
        </div>
      </div>

      {report.media_url ? (
        report.media_url.startsWith("http") ? (
          // eslint-disable-next-line @next/next/no-img-element -- moderation thumbnail of a user-supplied URL; next/image needs a configured host allowlist that reported content can't satisfy.
          <img
            src={report.media_url}
            alt="Reported media"
            className="max-h-48 w-auto rounded-lg border border-[var(--color-border)] object-contain self-start"
          />
        ) : (
          <p className="text-xs text-[var(--color-text-secondary)]">
            Attached {report.media_type ?? "media"} — private chat attachment, not renderable here.
          </p>
        )
      ) : null}

      <p className="text-sm text-[var(--color-text-secondary)]">Reason: {report.reason}</p>

      <p className="text-xs text-[var(--color-text-secondary)]">
        Reported by {report.reporter_name}
        {report.reporter_is_new ? " (new account)" : ""} · {new Date(report.reported_at).toLocaleString()}
        {report.author_name ? (
          <>
            {" "}
            · Author: {report.author_name}
            {report.author_is_new ? " (new account)" : ""}
          </>
        ) : null}
      </p>

      <div className="flex flex-wrap items-center gap-2 pt-1">
        <button
          type="button"
          disabled={isPending || report.status === "reviewed"}
          onClick={markReviewed}
          className="text-xs font-bold px-3 py-1.5 rounded-full border border-[var(--color-border)] disabled:opacity-40">
          Mark reviewed
        </button>
        <button
          type="button"
          disabled={isPending || report.status === "dismissed"}
          onClick={() => setShowDismissInput((v) => !v)}
          className="text-xs font-bold px-3 py-1.5 rounded-full border border-[var(--color-border)] disabled:opacity-40">
          Dismiss
        </button>
        {removal ? (
          <button
            type="button"
            disabled={isPending}
            onClick={() => setShowRemovalInput((v) => !v)}
            className="text-xs font-bold px-3 py-1.5 rounded-full border border-[var(--color-danger)] text-[var(--color-danger)] disabled:opacity-40">
            {removal.label}
          </button>
        ) : null}
        {banTargetUserId && report.target_user_banned ? (
          <button
            type="button"
            disabled={isPending}
            onClick={submitUnban}
            className="text-xs font-bold px-3 py-1.5 rounded-full border border-[var(--color-border)] disabled:opacity-40">
            Unban user
          </button>
        ) : banTargetUserId ? (
          <button
            type="button"
            disabled={isPending}
            onClick={() => setShowBanInput((v) => !v)}
            className="text-xs font-bold px-3 py-1.5 rounded-full bg-[var(--color-danger)] text-white disabled:opacity-40">
            Ban user
          </button>
        ) : null}
      </div>

      {showDismissInput ? (
        <div className="flex items-center gap-2 pt-1">
          <input
            value={dismissReason}
            onChange={(e) => setDismissReason(e.target.value)}
            placeholder="Why is this report dismissed? (optional)"
            className="flex-1 rounded-lg border border-[var(--color-border)] px-2 py-1 text-sm"
          />
          <button
            type="button"
            disabled={isPending}
            onClick={submitDismiss}
            className="text-xs font-bold px-3 py-1.5 rounded-full border border-[var(--color-border)] disabled:opacity-40">
            Confirm dismiss
          </button>
        </div>
      ) : null}

      {showRemovalInput && removal ? (
        <div className="flex items-center gap-2 pt-1">
          <input
            value={removalReason}
            onChange={(e) => setRemovalReason(e.target.value)}
            placeholder="Reason for removal (goes to the audit log)"
            className="flex-1 rounded-lg border border-[var(--color-border)] px-2 py-1 text-sm"
          />
          <button
            type="button"
            disabled={isPending}
            onClick={submitRemoval}
            className="text-xs font-bold px-3 py-1.5 rounded-full bg-[var(--color-danger)] text-white disabled:opacity-40">
            Confirm removal
          </button>
        </div>
      ) : null}

      {showBanInput ? (
        <div className="flex items-center gap-2 pt-1">
          <input
            value={banReason}
            onChange={(e) => setBanReason(e.target.value)}
            placeholder="Reason for ban"
            className="flex-1 rounded-lg border border-[var(--color-border)] px-2 py-1 text-sm"
          />
          <button
            type="button"
            disabled={isPending || !banReason.trim()}
            onClick={submitBan}
            className="text-xs font-bold px-3 py-1.5 rounded-full bg-[var(--color-danger)] text-white disabled:opacity-40">
            Confirm ban
          </button>
        </div>
      ) : null}

      {error ? <p className="text-xs text-[var(--color-danger)]">{error}</p> : null}
    </div>
  );
}
