import { verifyAdmin } from "@/lib/dal";
import { createClient } from "@/lib/supabase/server";
import { Nav } from "../nav";

function pct(n: number | null): string {
  if (n === null) return "—";
  return `${Math.round(n * 100)}%`;
}

function week(dateStr: string): string {
  return new Date(dateStr).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export default async function GrowthPage() {
  const session = await verifyAdmin();
  const supabase = await createClient();

  const [
    signupTrend,
    funnel,
    snapshot,
    retention,
    communityHealth,
    eventMetrics,
    networkGrowth,
    safety,
    reportsByType,
    campuses,
  ] = await Promise.all([
    supabase.rpc("get_signup_trend", { weeks: 12 }),
    supabase.rpc("get_weekly_funnel", { weeks: 8 }),
    supabase.rpc("get_active_user_snapshot"),
    supabase.rpc("get_retention_cohorts", { weeks: 8 }),
    supabase.rpc("get_community_health"),
    supabase.rpc("get_event_metrics", { weeks: 12 }),
    supabase.rpc("get_network_growth", { weeks: 12 }),
    supabase.rpc("get_safety_overview"),
    supabase.rpc("get_reports_by_type"),
    supabase.rpc("get_campus_comparison"),
  ]);

  const dau = snapshot.data?.[0];
  const safetyRow = safety.data?.[0];

  return (
    <>
      <Nav session={session} />
      <main className="max-w-5xl mx-auto w-full px-6 py-8 flex flex-col gap-10">
        <div>
          <h1 className="text-lg font-bold">Growth</h1>
          <p className="text-sm text-[var(--color-text-secondary)] mt-1">
            DAU/WAU/MAU and retention are computed from each user&apos;s last-seen timestamp, not a full activity log
            — they&apos;re accurate as current snapshots, but there&apos;s no historical day-by-day trend for them
            yet. Everything else below (signups, funnel, community activity, events, connections, safety) is a real
            historical trend built from existing timestamps.
          </p>
        </div>

        {/* Active users snapshot */}
        <section>
          <h2 className="text-sm font-bold mb-3">Active users (right now)</h2>
          <div className="grid grid-cols-4 gap-3">
            <Stat label="DAU" value={dau?.dau} />
            <Stat label="WAU" value={dau?.wau} />
            <Stat label="MAU" value={dau?.mau} />
            <Stat label="DAU/MAU" value={dau ? pct(dau.dau_mau_ratio) : undefined} />
          </div>
          {snapshot.error ? <ErrorNote message={snapshot.error.message} /> : null}
        </section>

        {/* Weekly funnel — the headline view */}
        <section>
          <h2 className="text-sm font-bold mb-1">Weekly funnel</h2>
          <p className="text-xs text-[var(--color-text-secondary)] mb-3">
            Sign-up → profile completed (within 7d) → joined a Kuo (within 7d) → activated (post/reply/RSVP/DM/join,
            within 7 days) → still active a week or more later. That last step is cumulative (last-seen-based, see
            the note above) — &ldquo;still active by wk+1&rdquo;, not a precise &ldquo;came back specifically in
            week 1&rdquo;.
          </p>
          <Table
            columns={[
              "Week",
              "Signups",
              "Profile completed (7d)",
              "Joined a Kuo (7d)",
              "Activated (7d)",
              "Still active wk+1",
            ]}
            rows={(funnel.data ?? []).map((r) => [
              week(r.cohort_week),
              r.cohort_size,
              `${r.profile_completed} (${pct(r.cohort_size ? r.profile_completed / r.cohort_size : null)})`,
              `${r.joined_kuo_7d} (${pct(r.cohort_size ? r.joined_kuo_7d / r.cohort_size : null)})`,
              `${r.activated_7d} (${pct(r.cohort_size ? r.activated_7d / r.cohort_size : null)})`,
              `${r.returned_next_week} (${pct(r.cohort_size ? r.returned_next_week / r.cohort_size : null)})`,
            ])}
          />
          {funnel.error ? <ErrorNote message={funnel.error.message} /> : null}
        </section>

        {/* Signup trend */}
        <section>
          <h2 className="text-sm font-bold mb-3">Signups</h2>
          <Table
            columns={["Week", "Signups", "Profiles completed"]}
            rows={(signupTrend.data ?? []).map((r) => [week(r.week_start), r.signups, r.profiles_completed])}
          />
          {signupTrend.error ? <ErrorNote message={signupTrend.error.message} /> : null}
        </section>

        {/* Retention */}
        <section>
          <h2 className="text-sm font-bold mb-1">Retention</h2>
          <p className="text-xs text-[var(--color-text-secondary)] mb-3">
            &ldquo;Still active at or after N days post-signup&rdquo; per cohort — a cumulative measure (see note
            above), not a precise single-day return rate.
          </p>
          <Table
            columns={["Cohort week", "Size", "D1", "W1", "M1"]}
            rows={(retention.data ?? []).map((r) => [
              week(r.cohort_week),
              r.cohort_size,
              `${r.d1_retained} (${pct(r.cohort_size ? r.d1_retained / r.cohort_size : null)})`,
              `${r.w1_retained} (${pct(r.cohort_size ? r.w1_retained / r.cohort_size : null)})`,
              `${r.m1_retained} (${pct(r.cohort_size ? r.m1_retained / r.cohort_size : null)})`,
            ])}
          />
          {retention.error ? <ErrorNote message={retention.error.message} /> : null}
        </section>

        {/* Community health */}
        <section>
          <h2 className="text-sm font-bold mb-1">Community health</h2>
          <p className="text-xs text-[var(--color-text-secondary)] mb-3">
            Health score (0-100) is a tunable heuristic — engagement ratio + volume + recency — not a precise
            measure. Sorted highest first.
          </p>
          <Table
            columns={["Kuo", "Members", "Active (30d)", "Posts (30d)", "Messages (30d)", "Score"]}
            rows={(communityHealth.data ?? []).map((r) => [
              `${r.name}${r.is_new_7d ? " · new" : ""}${r.is_inactive_30d ? " · inactive" : ""}`,
              r.member_count,
              r.active_members_30d,
              r.posts_30d,
              r.kuo_messages_30d,
              r.health_score ?? "—",
            ])}
          />
          {communityHealth.error ? <ErrorNote message={communityHealth.error.message} /> : null}
        </section>

        {/* Events */}
        <section>
          <h2 className="text-sm font-bold mb-1">Events</h2>
          <p className="text-xs text-[var(--color-text-secondary)] mb-3">
            No reminder-send log or attendance/check-in exists in this app yet, so reminder-to-attendance conversion
            can&apos;t be shown — only creation and RSVP (&ldquo;interested&rdquo;) volume.
          </p>
          <Table
            columns={["Week", "Events created", "Total RSVPs"]}
            rows={(eventMetrics.data ?? []).map((r) => [week(r.week_start), r.events_created, r.total_interest])}
          />
          {eventMetrics.error ? <ErrorNote message={eventMetrics.error.message} /> : null}
        </section>

        {/* Network growth */}
        <section>
          <h2 className="text-sm font-bold mb-1">Network growth</h2>
          <p className="text-xs text-[var(--color-text-secondary)] mb-3">
            &ldquo;Invites redeemed&rdquo; is approximated as joins into a private Kuo (the only way in) — individual
            invite-link creation isn&apos;t separately logged.
          </p>
          <Table
            columns={["Week", "Connection requests", "Connections accepted", "Private Kuo joins"]}
            rows={(networkGrowth.data ?? []).map((r) => [
              week(r.week_start),
              r.connections_sent,
              r.connections_accepted,
              r.private_kuo_joins,
            ])}
          />
          {networkGrowth.error ? <ErrorNote message={networkGrowth.error.message} /> : null}
        </section>

        {/* Safety */}
        <section>
          <h2 className="text-sm font-bold mb-3">Safety</h2>
          <div className="grid grid-cols-5 gap-3 mb-4">
            <Stat label="Pending reports" value={safetyRow?.pending_reports} danger={!!safetyRow?.pending_reports} />
            <Stat label="Avg pending age (hrs)" value={safetyRow?.avg_pending_report_age_hours} />
            <Stat label="Ban actions (30d)" value={safetyRow?.bans_30d} />
            <Stat label="Currently banned" value={safetyRow?.bans_total} />
            <Stat label="Blocked pairs" value={safetyRow?.blocked_relationships_total} />
          </div>
          <p className="text-xs text-[var(--color-text-secondary)] mb-3">
            &ldquo;Ban actions (30d)&rdquo; is every ban issued in the window, from the audit log — it doesn&apos;t
            drop back down if someone was later unbanned. &ldquo;Currently banned&rdquo; is a live count of active
            suspensions right now, which can be lower.
          </p>
          <Table
            columns={["Report type", "Total", "Pending"]}
            rows={(reportsByType.data ?? []).map((r) => [r.target_type, r.total, r.pending])}
          />
          {safety.error ? <ErrorNote message={safety.error.message} /> : null}
          {reportsByType.error ? <ErrorNote message={reportsByType.error.message} /> : null}
        </section>

        {/* Campus comparison */}
        <section>
          <h2 className="text-sm font-bold mb-1">Campus comparison</h2>
          <p className="text-xs text-[var(--color-text-secondary)] mb-3">
            Communities aren&apos;t school-scoped in this schema, so this covers what is directly attributable to a
            school: signups, activity, retention, events, and reports.
          </p>
          <Table
            columns={["School", "Signups", "Signups (30d)", "WAU", "7d retention", "Events (30d)", "Reports (30d)"]}
            rows={(campuses.data ?? []).map((r) => [
              r.school,
              r.signups_total,
              r.signups_30d,
              r.wau,
              pct(r.retained_7d_rate),
              r.events_30d,
              r.reports_30d,
            ])}
          />
          {campuses.error ? <ErrorNote message={campuses.error.message} /> : null}
        </section>
      </main>
    </>
  );
}

function Stat({ label, value, danger }: { label: string; value: number | string | undefined; danger?: boolean }) {
  return (
    <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-3">
      <p className="text-xs text-[var(--color-text-secondary)]">{label}</p>
      <p className={`text-xl font-bold ${danger ? "text-[var(--color-danger)]" : ""}`}>{value ?? "—"}</p>
    </div>
  );
}

function Table({ columns, rows }: { columns: string[]; rows: (string | number)[][] }) {
  return (
    <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-[var(--color-border)]">
            {columns.map((c) => (
              <th key={c} className="text-left font-bold px-3 py-2 whitespace-nowrap">
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr>
              <td className="px-3 py-3 text-[var(--color-text-secondary)]" colSpan={columns.length}>
                No data yet.
              </td>
            </tr>
          ) : (
            rows.map((row, i) => (
              <tr key={i} className="border-b border-[var(--color-border)] last:border-b-0">
                {row.map((cell, j) => (
                  <td key={j} className="px-3 py-2 whitespace-nowrap">
                    {cell}
                  </td>
                ))}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}

function ErrorNote({ message }: { message: string }) {
  return <p className="text-xs text-[var(--color-danger)] mt-2">Couldn&apos;t load: {message}</p>;
}
