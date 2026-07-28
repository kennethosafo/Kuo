import Link from "next/link";

import { verifyAdmin } from "@/lib/dal";
import { createClient } from "@/lib/supabase/server";
import { Nav } from "../nav";
import { ReportRow } from "./report-row";

const PAGE_SIZE = 50;

const statusTabs = [
  { key: "pending", label: "Pending" },
  { key: "reviewed", label: "Reviewed" },
  { key: "dismissed", label: "Dismissed" },
  { key: "all", label: "All" },
] as const;

type StatusTab = (typeof statusTabs)[number]["key"];

function isStatusTab(value: string | undefined): value is StatusTab {
  return statusTabs.some((tab) => tab.key === value);
}

export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const session = await verifyAdmin();
  const supabase = await createClient();

  const params = await searchParams;
  const rawStatus = typeof params.status === "string" ? params.status : undefined;
  const status: StatusTab = isStatusTab(rawStatus) ? rawStatus : "pending";
  const rawPage = typeof params.page === "string" ? Number.parseInt(params.page, 10) : Number.NaN;
  const page = Number.isInteger(rawPage) && rawPage > 0 ? rawPage : 1;

  const { data: reports, error } = await supabase.rpc("get_reports_for_review", {
    status_filter: status === "all" ? null : status,
    page_limit: PAGE_SIZE,
    page_offset: (page - 1) * PAGE_SIZE,
  });

  function pageHref(targetPage: number): string {
    const query = new URLSearchParams({ status, page: String(targetPage) });
    return `/reports?${query.toString()}`;
  }

  return (
    <>
      <Nav session={session} />
      <main className="max-w-4xl mx-auto w-full px-6 py-8 flex flex-col gap-4">
        <h1 className="text-lg font-bold">Reports</h1>

        <div className="flex items-center gap-2">
          {statusTabs.map((tab) => (
            <Link
              key={tab.key}
              href={`/reports?status=${tab.key}`}
              className={`text-xs font-bold px-3 py-1.5 rounded-full border border-[var(--color-border)] ${
                status === tab.key
                  ? "bg-[var(--color-surface-selected)]"
                  : "text-[var(--color-text-secondary)]"
              }`}>
              {tab.label}
            </Link>
          ))}
        </div>

        {error ? (
          <p className="text-sm text-[var(--color-danger)]">Couldn&apos;t load reports: {error.message}</p>
        ) : null}

        {reports && reports.length === 0 ? (
          <p className="text-sm text-[var(--color-text-secondary)]">No reports.</p>
        ) : null}

        {(reports ?? []).map((report) => (
          <ReportRow key={report.report_id} report={report} />
        ))}

        <div className="flex items-center justify-between pt-2">
          {page > 1 ? (
            <Link
              href={pageHref(page - 1)}
              className="text-xs font-bold px-3 py-1.5 rounded-full border border-[var(--color-border)]">
              ← Previous
            </Link>
          ) : (
            <span />
          )}
          <span className="text-xs text-[var(--color-text-secondary)]">Page {page}</span>
          {reports && reports.length === PAGE_SIZE ? (
            <Link
              href={pageHref(page + 1)}
              className="text-xs font-bold px-3 py-1.5 rounded-full border border-[var(--color-border)]">
              Next →
            </Link>
          ) : (
            <span />
          )}
        </div>
      </main>
    </>
  );
}
