"use client";

// Maintenance Report (Phase 1): analytics over PREVIEW requests. It never reads the
// real maintenance API, so real requests are untouched. History lists individual
// closed requests; this page shows statistics and trends.
import { useMemo, useState } from "react";
import { AlertTriangle, Ban, CheckCircle2, ClipboardList, Clock, Eye, Hourglass, RotateCcw, Search, ThumbsDown, Wrench } from "lucide-react";

import { DashboardCard } from "@/components/dashboard/content/DashboardCard";
import { PriorityBadge, RequestDetails, StatusBadge } from "@/components/dashboard/content/maintenance/MaintenanceParts";
import { BarChart, DonutChart, TrendChart } from "@/components/dashboard/content/reports/ReportCharts";
import { EmptyNote, FIELD, GLASS, Pager, ReportHeader, ReportSkeleton, StatCards, usePreview } from "@/components/dashboard/content/reports/ReportParts";
import { RoomModal as Modal } from "@/components/dashboard/content/super-admin/rooms/RoomModal";
import { cn } from "@/lib/cn";
import { HOSTEL_WIDE, MAINT_CATEGORIES, STATUS_LABEL, formatDay, type MaintRequest } from "@/lib/maintenance";
import {
  NO_MAINT_FILTERS,
  categoryCounts,
  filterRequests,
  fmtPct,
  maintByBlock,
  monthlyCounts,
  previewRequests,
  safePct,
  statusTotals,
  type MaintFilters,
} from "@/lib/reports-preview";
import { exportExcel, exportPdf, type Section } from "@/lib/report-preview-export";

const PAGE = 10;
const STATUSES = ["submitted", "in_progress", "resolved", "rejected", "cancelled"] as const;

export function MaintenanceReport() {
  const { data: rows, refreshing, refresh, at } = usePreview(() => previewRequests());
  const [filters, setFilters] = useState<MaintFilters>(NO_MAINT_FILTERS);
  const [page, setPage] = useState(1);
  const [viewing, setViewing] = useState<MaintRequest | null>(null);
  const [exporting, setExporting] = useState<"pdf" | "xlsx" | null>(null);

  const all = useMemo(() => rows ?? [], [rows]);
  const filtered = useMemo(() => filterRequests(all, filters), [all, filters]);
  // The block table ignores the block filter so every block stays visible and can be picked.
  const forBlocks = useMemo(() => filterRequests(all, filters, true), [all, filters]);

  if (!rows) return <ReportSkeleton />;

  const totals = statusTotals(filtered);
  const blocks = maintByBlock(forBlocks);
  const blockTotals = statusTotals(forBlocks);
  const categories = categoryCounts(filtered);
  const months = monthlyCounts(filtered);
  const blockNames = [...new Set(all.map((r) => r.block))].filter((b) => b !== HOSTEL_WIDE).sort();
  const active = JSON.stringify(filters) !== JSON.stringify(NO_MAINT_FILTERS);
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE));
  const current = Math.min(page, pages);
  const pageRows = filtered.slice((current - 1) * PAGE, current * PAGE);
  const set = (patch: Partial<MaintFilters>) => {
    setFilters({ ...filters, ...patch });
    setPage(1);
  };

  const stats = [
    { label: "Total Requests", value: totals.total, caption: "in this view", Icon: ClipboardList },
    { label: "Open Requests", value: totals.submitted, caption: "submitted, not started", Icon: Hourglass },
    { label: "In Progress", value: totals.in_progress, caption: "being worked on", Icon: Clock },
    { label: "Resolved", value: totals.resolved, caption: "completed", Icon: CheckCircle2 },
    { label: "Rejected", value: totals.rejected, caption: "not accepted", Icon: ThumbsDown },
    { label: "Cancelled", value: totals.cancelled, caption: "cancelled by students", Icon: Ban },
    { label: "Urgent Requests", value: totals.urgent, caption: "any status", Icon: AlertTriangle },
  ];

  const sections = (): Section[] => [
    { heading: "Summary", head: ["Total", "Open (Submitted)", "In Progress", "Resolved", "Rejected", "Cancelled", "Urgent"], body: [[totals.total, totals.submitted, totals.in_progress, totals.resolved, totals.rejected, totals.cancelled, totals.urgent]] },
    {
      heading: "Block-wise",
      head: ["Hostel Block", "Total", "Submitted", "In Progress", "Resolved", "Rejected", "Cancelled"],
      body: [...blocks.map((b) => [b.block, b.total, b.submitted, b.in_progress, b.resolved, b.rejected, b.cancelled]), ["Total", blockTotals.total, blockTotals.submitted, blockTotals.in_progress, blockTotals.resolved, blockTotals.rejected, blockTotals.cancelled]],
    },
    { heading: "Categories", head: ["Category", "Requests"], body: categories.map((c) => [c.category, c.count]) },
    { heading: "Priority", head: ["Priority", "Requests"], body: [["Normal", totals.total - totals.urgent], ["Urgent", totals.urgent]] },
    { heading: "Monthly", head: ["Month", "Requests created"], body: months.map((m) => [m.label, m.count]) },
    {
      heading: "Requests",
      head: ["Request ID", "Issue Title", "Created By", "Hostel Block", "Room", "Category", "Priority", "Submitted", "Completed", "Status"],
      body: filtered.map((r) => [r.id, r.title, r.createdBy.name, r.block, r.room ?? "", r.category, r.priority === "urgent" ? "Urgent" : "Normal", formatDay(r.createdAt), r.completedAt ? formatDay(r.completedAt) : "", STATUS_LABEL[r.status]]),
    },
  ];

  async function download(format: "pdf" | "xlsx") {
    setExporting(format);
    try {
      if (format === "pdf") await exportPdf("maintenance-report", "Maintenance Report", sections());
      else await exportExcel("maintenance-report", sections());
    } finally {
      setExporting(null);
    }
  }

  return (
    <div className="flex w-full flex-col gap-4 pt-4 xl:pt-5">
      <ReportHeader title="Maintenance Report" subtitle="Maintenance statistics and trends across the hostel." at={at} refreshing={refreshing} onRefresh={refresh} onExport={download} exporting={exporting} disabled={filtered.length === 0} />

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
          <select aria-label="Hostel block" value={filters.block} onChange={(e) => set({ block: e.target.value })} className={`${FIELD} self-end`}>
            <option value="all">All Blocks</option>
            {[...blockNames, HOSTEL_WIDE].map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </select>
          <select aria-label="Category" value={filters.category} onChange={(e) => set({ category: e.target.value })} className={`${FIELD} self-end`}>
            <option value="all">All Categories</option>
            {MAINT_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <select aria-label="Priority" value={filters.priority} onChange={(e) => set({ priority: e.target.value })} className={`${FIELD} self-end`}>
            <option value="all">All Priorities</option>
            <option value="normal">Normal</option>
            <option value="urgent">Urgent</option>
          </select>
          <select aria-label="Status" value={filters.status} onChange={(e) => set({ status: e.target.value })} className={`${FIELD} self-end`}>
            <option value="all">All Status</option>
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {STATUS_LABEL[s]}
              </option>
            ))}
          </select>
          <button type="button" className={`${GLASS} self-end`} disabled={!active} onClick={() => { setFilters(NO_MAINT_FILTERS); setPage(1); }}>
            <RotateCcw className="h-3.5 w-3.5" />
            Reset
          </button>
        </div>
      </DashboardCard>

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
            <tbody>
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

      {filtered.length === 0 ? (
        <DashboardCard className="sa-dashboard-card sa-dashboard-card--pearl" bodyClassName="px-4">
          <EmptyNote>No requests match your filters. Reset the filters to see the full report.</EmptyNote>
        </DashboardCard>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
            <DashboardCard title="Category-wise Requests" className="sa-dashboard-card sa-dashboard-card--pearl" bodyClassName="px-[15px] py-4">
              <BarChart label="Requests by category" data={categories.map((c) => ({ label: c.category, value: c.count }))} />
            </DashboardCard>
            <DashboardCard title="Priority" subtitle="Normal compared with Urgent" className="sa-dashboard-card sa-dashboard-card--pearl" bodyClassName="px-[15px] py-4">
              <DonutChart
                label="Requests by priority"
                centre={fmtPct(safePct(totals.urgent, totals.total))}
                caption="urgent"
                slices={[
                  { label: "Normal requests", value: totals.total - totals.urgent, tone: "stroke-primary/40", dot: "bg-primary/40" },
                  { label: "Urgent requests", value: totals.urgent, tone: "stroke-red-500", dot: "bg-red-500" },
                ]}
              />
            </DashboardCard>
            <DashboardCard title="Monthly Request Trend" subtitle="Requests created per month" className="sa-dashboard-card sa-dashboard-card--pearl" bodyClassName="px-[15px] py-4">
              <TrendChart label="Requests created per month" data={months.map((m) => ({ label: m.label, value: m.count }))} />
            </DashboardCard>
          </div>

          <DashboardCard title="Recent Maintenance Requests" subtitle={`Showing ${filtered.length} requests, newest first`} icon={<ClipboardList className="h-[18px] w-[18px]" />} className="sa-dashboard-card sa-dashboard-card--pearl" bodyClassName="flex flex-col gap-4 px-[15px] py-4 sm:px-[19px]">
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
                <tbody>
                  {pageRows.map((r) => (
                    <tr key={r.id} className="border-t border-slate-200/70">
                      <th scope="row" className="px-3 py-2.5 text-left font-semibold text-primary">
                        {r.id}
                      </th>
                      <td className="max-w-[180px] break-words px-3 font-semibold text-heading">{r.title}</td>
                      <td className="px-3">{r.createdBy.name}</td>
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
                        <button type="button" className={GLASS} onClick={() => setViewing(r)} aria-label={`View request ${r.id}`}>
                          <Eye className="h-3.5 w-3.5" />
                          View
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <ul className="grid grid-cols-1 gap-2.5 md:grid-cols-2 xl:hidden">
              {pageRows.map((r) => (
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
                    <button type="button" className={GLASS} onClick={() => setViewing(r)} aria-label={`View request ${r.id}`}>
                      <Eye className="h-3.5 w-3.5" />
                      View
                    </button>
                  </div>
                </li>
              ))}
            </ul>
            <Pager page={current} pages={pages} onPage={setPage} />
          </DashboardCard>
        </>
      )}

      {viewing && (
        <Modal title={viewing.title} description={`${viewing.id} (preview request)`} icon={<Wrench className="h-[18px] w-[18px]" />} onClose={() => setViewing(null)}>
          <RequestDetails request={viewing} showStudent />
          <button type="button" data-autofocus className={`${GLASS} mt-4 w-full`} onClick={() => setViewing(null)}>
            Close
          </button>
        </Modal>
      )}
    </div>
  );
}
