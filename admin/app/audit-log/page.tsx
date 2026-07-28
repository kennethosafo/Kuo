import { verifyAdmin } from "@/lib/dal";
import { createClient } from "@/lib/supabase/server";
import { Nav } from "../nav";

export default async function AuditLogPage() {
  const session = await verifyAdmin();
  const supabase = await createClient();

  const { data: entries, error } = await supabase.rpc("get_moderation_log");

  return (
    <>
      <Nav session={session} />
      <main className="max-w-4xl mx-auto w-full px-6 py-8 flex flex-col gap-3">
        <h1 className="text-lg font-bold">Audit log</h1>
        <p className="text-sm text-[var(--color-text-secondary)]">
          Append-only — every moderation action taken through this dashboard, in order.
        </p>

        {error ? (
          <p className="text-sm text-[var(--color-danger)]">Couldn&apos;t load the audit log: {error.message}</p>
        ) : null}

        <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] divide-y divide-[var(--color-border)]">
          {(entries ?? []).map((entry) => (
            <div key={entry.id} className="p-3 text-sm flex flex-col gap-0.5">
              <p>
                <span className="font-medium">{entry.actor_name ?? "Unknown"}</span> — {entry.action} ({entry.target_type}
                {entry.target_id ? `: ${entry.target_id}` : ""})
              </p>
              {entry.reason ? (
                <p className="text-[var(--color-text-secondary)] text-xs">Reason: {entry.reason}</p>
              ) : null}
              <p className="text-[var(--color-text-secondary)] text-xs">
                {new Date(entry.created_at).toLocaleString()}
              </p>
            </div>
          ))}
          {entries && entries.length === 0 ? (
            <p className="p-3 text-sm text-[var(--color-text-secondary)]">No actions logged yet.</p>
          ) : null}
        </div>
      </main>
    </>
  );
}
