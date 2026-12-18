"use client";

// Maintenance Report: live analytics from /api/warden/reports/maintenance. It aggregates the
// real maintenance requests (the same collection as Open Requests and History) and never
// changes them. History lists individual closed requests; this page shows statistics.
import { Select } from "@/components/ThemedSelect";
import { useEffect, useState } from "react";
import { AlertTriangle, Ban, CheckCircle2, ClipboardList, Clock, Eye, Hourglass, RotateCcw, Search, ThumbsDown, Wrench } from "lucide-react";

import { DashboardCard } from "@/components/dashboard/content/DashboardCard";
import { PriorityBadge, StatusBadge } from "@/components/dashboard/content/maintenance/MaintenanceParts";
import { WardenRequestModal } from "@/components/dashboard/content/maintenance/WardenRequestModal";
import { BarChart, DonutChart, TrendChart } from "@/components/dashboard/content/reports/ReportCharts";
import { EmptyNote, FIELD, GLASS, Pager, ReportHeader, ReportSkeleton, StatCards } from "@/components/dashboard/content/reports/ReportParts";
import { LoadError } from "@/components/dashboard/content/rules/RulesParts";
import { DashboardReveal, DashboardSwap } from "@/components/dashboard/motion/DashboardMotion";
import { fetchAll, useMaintenanceReport } from "@/hooks/useReports";
import { cn } from "@/lib/cn";
import { MAINT_CATEGORIES, STATUS_LABEL, formatDay } from "@/lib/maintenance";
import { NOT_SPECIFIED, fmtPct, safePct, type MaintenanceReportResponse } from "@/lib/reports";
import { exportExcel, exportPdf, type ExportMeta, type Section } from "@/lib/report-export-files";

const NONE = { from: "", to: "", block: "all", category: "all", priority: "all", status: "all", query: "" };
const STATUSES = ["submitted", "in_progress", "resolved", "rejected", "cancelled"] as const;
const monthLabel = (key: string) => {
  const [y, m] = key.split("-").map(Number) as [number, number];
  return new Date(y, m - 1, 1).toLocaleDateString("en-IN", { month: "short", year: "2-digit" });
};

export function MaintenanceReport() {
  const [filters, setFilters] = useState(NONE);
  const [search, setSearch] = useState(""); // debounced copy of filters.query
  const [page, setPage] = useState(1);
  const [viewing, setViewing] = useState<string | null>(null);
  const [exporting, setExporting] = useState<"pdf" | "xlsx" | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);

  const params = new URLSearchParams({ page: String(page), limit: "10", query: search });
  for (const key of ["from", "to"] as const) if (filters[key]) params.set(key, filters[key]);
  for (const key of ["block", "category", "priority", "status"] as const) if (filters[key] !== "all") params.set(key, filters[key]);
  const { data, ready, error, reload } = useMaintenanceReport(params);

  useEffect(() => {
    const timer = setTimeout(() => setSearch(filters.query.trim()), 300);
    return () => clearTimeout(timer);
  }, [filters.query]);

  useEffect(() => {
    // The server clamps an out-of-range page; only trust a response for the current request.
    if (data && ready && data.page !== page) setPage(data.page);
  }, [data, ready, page]);

  if (!data) {
    return (
      <div className="flex w-full flex-col gap-4 pt-4 xl:pt-5">
        {error ? <LoadError message={error} onRetry={reload} /> : <ReportSkeleton />}
      </div>
    );
  }

  const { summary: s, blocks, blockTotals, categories, priorities, monthly, requests } = data;
  const active = JSON.stringify({ ...filters, query: search }) !== JSON.stringify(NONE);
  const set = (patch: Partial<typeof NONE>) => {
    setFilters({ ...filters, ...patch });
    setPage(1);
  };
  const blockOptions = [...data.options.blocks, ...(blocks.some((b) => b.block === NOT_SPECIFIED) ? [NOT_SPECIFIED] : [])];

  const stats = [
    { label: "Total Requests", value: s.total, caption: "in this view", Icon: ClipboardList },
    { label: "Open Requests", value: s.open, caption: "submitted or in progress", Icon: Hourglass },
    { label: "In Progress", value: s.in_progress, caption: "being worked on", Icon: Clock },
    { label: "Resolved", value: s.resolved, caption: "completed", Icon: CheckCircle2 },
    { label: "Rejected", value: s.rejected, caption: "not accepted", Icon: ThumbsDown },
    { label: "Cancelled", value: s.cancelled, caption: "cancelled by students", Icon: Ban },
    { label: "Urgent Requests", value: s.urgent, caption: "any status", Icon: AlertTriangle },
  ];

  const filterText = [filters.from && `From: ${filters.from}`, filters.to && `To: ${filters.to}`, filters.block !== "all" && `Block: ${filters.block}`, filters.category !== "all" && `Category: ${filters.category}`, filters.priority !== "all" && `Priority: ${filters.priority}`, filters.status !== "all" && `Status: ${STATUS_LABEL[filters.status as (typeof STATUSES)[number]]}`, search && `Search: ${search}`].filter(Boolean).join("; ");

  async function download(format: "pdf" | "xlsx") {
    setExporting(format);
    setExportError(null);
    try {
      // The complete filtered data, fetched fresh so it matches the database right now.
      const full = await fetchAll<MaintenanceReportResponse>("/api/warden/reports/maintenance", params);
      const t = full.summary;
      const meta: ExportMeta = {
        title: "Maintenance Report",
        generatedAt: new Date(full.generatedAt),
        filters: filterText,
        note: full.truncated ? `Only the first ${full.requests.length} of ${full.total} requests are included.` : undefined,
      };
      const sections: Section[] = [
        { heading: "Summary", head: ["Total", "Open (Submitted + In Progress)", "In Progress", "Resolved", "Rejected", "Cancelled", "Urgent"], body: [[t.total, t.open, t.in_progress, t.resolved, t.rejected, t.cancelled, t.urgent]] },
        { heading: "Block-wise", head: ["Hostel Block", "Total", "Submitted", "In Progress", "Resolved", "Rejected", "Cancelled"], body: [...full.blocks.map((b) => [b.block, b.total, b.submitted, b.in_progress, b.resolved, b.rejected, b.cancelled]), ["Total", full.blockTotals.total, full.blockTotals.submitted, full.blockTotals.in_progress, full.blockTotals.resolved, full.blockTotals.rejected, full.blockTotals.cancelled]] },
        { heading: "Categories", head: ["Category", "Requests"], body: [...full.categories.map((c) => [c.category, c.count]), ...(full.uncategorised ? [["Uncategorised", full.uncategorised]] : [])] },
        { heading: "Priority", head: ["Priority", "Requests"], body: [["Normal", full.priorities.normal], ["Urgent", full.priorities.urgent]] },
        { heading: "Monthly", head: ["Month", "Requests created"], body: full.monthly.map((m) => [monthLabel(m.month), m.count]) },
        {
          heading: "Requests",
          head: ["Request ID", "Issue Title", "Created By", "Register Number", "Creator Role", "Hostel Block", "Room", "Category", "Priority", "Submitted", "Completed", "Status"],
          body: full.requests.map((r) => [r.id, r.title, r.createdBy.name, r.createdBy.registerNumber ?? "", r.createdBy.kind === "student" ? "Student" : "Warden", r.block, r.room ?? "", r.category, r.priority === "urgent" ? "Urgent" : "Normal", formatDay(r.createdAt), r.completedAt ? formatDay(r.completedAt) : "", STATUS_LABEL[r.status]]),
        },
      ];
      if (format === "pdf") await exportPdf("maintenance-report", meta, sections);
      else await exportExcel("maintenance-report", meta, sections);
    } catch (err) {
      setExportError(err instanceof Error ? err.message : "Unable to export. Please try again.");
    } finally {
      setExporting(null);
    }
  }

  return (
    <DashboardReveal className="flex w-full flex-col gap-4 pt-4 xl:pt-5">
      <ReportHeader title="Maintenance Report" subtitle="Maintenance statistics and trends across the hostel." at={data.generatedAt} refreshing={!ready} onRefresh={reload} onExport={download} exporting={exporting} disabled={s.total === 0} />
      {error && <LoadError message={error} onRetry={reload} />}
      {exportError && <LoadError message={exportError} onRetry={() => setExportError(null)} />}

      <DashboardCard title="Filters" className="sa-dashboard-card sa-dashboard-card--pearl" bodyClassName="flex flex-col gap-2.5 px-[15px] py-4 sm:px-[19px]">
        <label className="relative block">
          <span className="sr-only">Search requests</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-heading/40" />
          <input type="search" value={filters.query} maxLength={60} onChange={(e) => set({ query: e.target.value })} placeholder="Search by request ID, issue title or creator" className={`${FIELD} pl-9`} />
        </label>
        <div className="grid grid-cols-2 gap-2.5 md:grid-cols-4 xl:grid-cols-[9rem_9rem_1fr_1.3fr_1fr_1fr_auto]">
          <label className="text-[11px] font-semibold text-heading/50">
            From
            <input type="date" aria-label="Date from" value={filters.from} max={filters.to || undefined} onChange={(e) => set({ from: e.target.value })} className={`${FIELD} mt-0.5`} />
          </label>
          <label className="text-[11px] font-semibold text-heading/50">
            To
            <input type="date" aria-label="Date to" value={filters.to} min={filters.from || undefined} onChange={(e) => set({ to: e.target.value })} className={`${FIELD} mt-0.5`} />
          </label>
          <Select aria-label="Hostel block" value={filters.block} onChange={(e) => set({ block: e.target.value })} className={`${FIELD} self-end`}>
            <option value="all">All Blocks</option>
            {blockOptions.map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </Select>
          <Select aria-label="Category" value={filters.category} onChange={(e) => set({ category: e.target.value })} className={`${FIELD} self-end`}>
            <option value="all">All Categories</option>
            {MAINT_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </Select>
          <Select aria-label="Priority" value={filters.priority} onChange={(e) => set({ priority: e.target.value })} className={`${FIELD} self-end`}>
            <option value="all">All Priorities</option>
            <option value="normal">Normal</option>
            <option value="urgent">Urgent</option>
          </Select>
          <Select aria-label="Status" value={filters.status} onChange={(e) => set({ status: e.target.value })} className={`${FIELD} self-end`}>
            <option value="all">All Status</option>
            {STATUSES.map((x) => (
              <option key={x} value={x}>
                {STATUS_LABEL[x]}
              </option>
            ))}
          </Select>
          <button type="button" className={`${GLASS} self-end`} disabled={!active} onClick={() => { setFilters(NONE); setSearch(""); setPage(1); }}>
            <RotateCcw className="h-3.5 w-3.5" />
            Reset
          </button>
        </div>
      </DashboardCard>

      <div data-reveal-group aria-live="polite" className={cn("flex flex-col gap-4", !ready && "opacity-60 transition-opacity")}>
        <StatCards stats={stats} columns="md:grid-cols-4 xl:grid-cols-7" />

        <DashboardCard title="Block-wise Maintenance" subtitle="Select a block to filter the whole report" icon={<Wrench className="h-[18px] w-[18px]" />} className="sa-dashboard-card sa-dashboard-card--pearl" bodyClassName="px-[15px] py-4 sm:px-[19px]">
            <div className="oasys-scrollbar overflow-x-auto">
              <table className="w-full min-w-[620px] text-left text-[12.5px]">
                <thead>
                  <tr className="text-[11px] font-semibold uppercase tracking-wide text-heading/45">
                    {["Hostel Block", "Total", "Submitted", "In Progress", "Resolved", "Rejected", "Cancelled"].map((h) => (
                      <th key={h} scope="col" className="px-3 pb-2">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody data-rows>
                  {blocks.map((b) => (
                    <tr key={b.block} className={cn("border-t border-slate-200/70", filters.block === b.block && "bg-primary/[0.07]")}>
                      <th scope="row" className="px-3 py-2.5 text-left">
                        <button type="button" aria-pressed={filters.block === b.block} aria-label={`Filter by ${b.block}`} className="font-semibold text-primary hover:underline" onClick={() => set({ block: filters.block === b.block ? "all" : b.block })}>
                          {b.block}
                        </button>
                      </th>
                      <td className="px-3 font-semibold tabular-nums">{b.total}</td>
                      <td className="px-3 tabular-nums">{b.submitted}</td>
                      <td className="px-3 tabular-nums">{b.in_progress}</td>
                      <td className="px-3 tabular-nums">{b.resolved}</td>
                      <td className="px-3 tabular-nums">{b.rejected}</td>
                      <td className="px-3 tabular-nums">{b.cancelled}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t-2 border-primary/30 font-semibold text-heading">
                    <th scope="row" className="px-3 py-2.5 text-left">
                      Total
                    </th>
                    <td className="px-3 tabular-nums">{blockTotals.total}</td>
                    <td className="px-3 tabular-nums">{blockTotals.submitted}</td>
                    <td className="px-3 tabular-nums">{blockTotals.in_progress}</td>
                    <td className="px-3 tabular-nums">{blockTotals.resolved}</td>
                    <td className="px-3 tabular-nums">{blockTotals.rejected}</td>
                    <td className="px-3 tabular-nums">{blockTotals.cancelled}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
        </DashboardCard>

        {s.total === 0 ? (
          <DashboardCard className="sa-dashboard-card sa-dashboard-card--pearl" bodyClassName="px-4">
            <EmptyNote>{active ? "No requests match your filters. Reset the filters to see the full report." : "No maintenance requests have been submitted yet."}</EmptyNote>
          </DashboardCard>
        ) : (
          <>
            <div data-reveal-group className="grid grid-cols-1 gap-4 xl:grid-cols-3">
              <DashboardCard title="Category-wise Requests" className="sa-dashboard-card sa-dashboard-card--pearl" bodyClassName="px-[15px] py-4">
                <BarChart label="Requests by category" data={[...categories.map((c) => ({ label: c.category, value: c.count })), ...(data.uncategorised ? [{ label: "Uncategorised", value: data.uncategorised }] : [])]} />
              </DashboardCard>
              <DashboardCard title="Priority" subtitle="Normal compared with Urgent" className="sa-dashboard-card sa-dashboard-card--pearl" bodyClassName="px-[15px] py-4">
                <DonutChart
                  label="Requests by priority"
                  centre={fmtPct(safePct(priorities.urgent, priorities.normal + priorities.urgent))}
                  caption="urgent"
                  slices={[
                    { label: "Normal requests", value: priorities.normal, tone: "stroke-primary/40", dot: "bg-primary/40" },
                    { label: "Urgent requests", value: priorities.urgent, tone: "stroke-red-500", dot: "bg-red-500" },
                  ]}
                />
              </DashboardCard>
              <DashboardCard title="Monthly Request Trend" subtitle="Requests created per month" className="sa-dashboard-card sa-dashboard-card--pearl" bodyClassName="px-[15px] py-4">
                <TrendChart label="Requests created per month" data={monthly.map((m) => ({ label: monthLabel(m.month), value: m.count }))} />
              </DashboardCard>
            </div>

            <DashboardCard title="Recent Maintenance Requests" subtitle={`Showing ${data.total} requests, newest first`} icon={<ClipboardList className="h-[18px] w-[18px]" />} className="sa-dashboard-card sa-dashboard-card--pearl" bodyClassName="flex flex-col gap-4 px-[15px] py-4 sm:px-[19px]">
              <DashboardSwap id={`${data.page}|${JSON.stringify({ ...filters, query: search })}`} ready={ready}>
              <div className="oasys-scrollbar hidden overflow-x-auto xl:block">
                <table className="w-full min-w-[980px] text-left text-[12.5px]">
                  <thead>
                    <tr className="text-[11px] font-semibold uppercase tracking-wide text-heading/45">
                      {["Request ID", "Issue Title", "Created By", "Block", "Room", "Category", "Priority", "Submitted", "Completed", "Status", "Action"].map((h) => (
                        <th key={h} scope="col" className="px-3 pb-2">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody data-rows>
                    {requests.map((r) => (
                      <tr key={r.id} className="border-t border-slate-200/70">
                        <th scope="row" className="px-3 py-2.5 text-left font-semibold text-primary">
                          {r.id}
                        </th>
                        <td className="max-w-[180px] break-words px-3 font-semibold text-heading">{r.title}</td>
                        <td className="px-3">
                          {r.createdBy.name}
                          <span className="block text-[11px] text-heading/45">{r.createdBy.kind === "student" ? (r.createdBy.registerNumber ?? "Student") : "Warden"}</span>
                        </td>
                        <td className="px-3">{r.block}</td>
                        <td className="px-3">{r.room ?? "-"}</td>
                        <td className="px-3">{r.category}</td>
                        <td className="px-3">
                          <PriorityBadge priority={r.priority} />
                        </td>
                        <td className="px-3">{formatDay(r.createdAt)}</td>
                        <td className="px-3">{r.completedAt ? formatDay(r.completedAt) : "-"}</td>
                        <td className="px-3">
                          <StatusBadge status={r.status} />
                        </td>
                        <td className="px-3">
                          <button type="button" className={GLASS} onClick={() => setViewing(r.id)} aria-label={`View request ${r.id}`}>
                            <Eye className="h-3.5 w-3.5" />
                            View
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <ul data-rows className="grid grid-cols-1 gap-2.5 md:grid-cols-2 xl:hidden">
                {requests.map((r) => (
                  <li key={r.id} className="sa-student-action-btn flex flex-col gap-2 rounded-2xl border border-slate-200/80 bg-white/80 p-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[12px] font-semibold text-primary">{r.id}</span>
                      <StatusBadge status={r.status} />
                    </div>
                    <p className="break-words text-[14px] font-semibold text-heading">{r.title}</p>
                    <p className="text-[12px] font-medium text-heading/60">
                      {r.category}, {r.room ? `${r.block}, ${r.room}` : r.block}
                    </p>
                    <p className="text-[12px] font-medium text-heading/60">
                      {r.createdBy.name}, submitted {formatDay(r.createdAt)}
                      {r.completedAt ? `, completed ${formatDay(r.completedAt)}` : ""}
                    </p>
                    <div className="flex items-center justify-between gap-2">
                      <PriorityBadge priority={r.priority} />
                      <button type="button" className={GLASS} onClick={() => setViewing(r.id)} aria-label={`View request ${r.id}`}>
                        <Eye className="h-3.5 w-3.5" />
                        View
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
              </DashboardSwap>
              <Pager page={data.page} pages={data.totalPages} onPage={setPage} />
            </DashboardCard>
          </>
        )}
      </div>

      {viewing && <WardenRequestModal requestId={viewing} readOnly onClose={() => setViewing(null)} onDone={() => setViewing(null)} />}
    </DashboardReveal>
  );
}
