// SuperAdminGenerateReport.tsx — "Generate Report" page (Super Admin dashboard
// -> Quick Actions -> Generate Report).
//
// PHASE 2 — connected to MongoDB. Filter options and the report preview come
// from GET /api/super-admin/reports (Super Admin only; see
// app/api/super-admin/reports/route.ts). Layout and styling are unchanged from
// Phase 1. The export buttons stay disabled until the PDF / Excel / CSV /
// Print phases.
"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  DoorClosed,
  Eye,
  FileBarChart,
  FileSpreadsheet,
  FileText,
  GraduationCap,
  Printer,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
  Table2,
} from "lucide-react";

import { DashboardCard } from "@/components/dashboard/content/DashboardCard";
import { cn } from "@/lib/cn";
import {
  DEFAULT_REPORT_FILTERS,
  FILTER_LABELS,
  REPORT_CATEGORIES,
  STATUS_OPTIONS,
  type ReportCategory,
  type ReportCategoryId,
  type ReportFilterKey,
  type ReportFilterValues,
  type ReportOptions,
  type ReportResponse,
  type ReportSummaryItem,
  type SelectOption,
} from "@/lib/super-admin-reports";

const CATEGORY_ICONS: Record<ReportCategory["icon"], typeof ClipboardList> = {
  attendance: ClipboardList,
  students: GraduationCap,
  rooms: DoorClosed,
  wardens: ShieldCheck,
  overall: FileBarChart,
};

const FIELD =
  "sa-student-action-btn w-full rounded-xl border border-slate-200/80 bg-white/80 px-3 py-2 text-[12.5px] font-medium text-heading " +
  "backdrop-blur-md focus:border-primary/40 focus:outline-none focus:ring-2 focus:ring-primary/30";

const GLASS_BUTTON =
  "sa-student-action-btn inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200/80 bg-white/80 px-3.5 py-2 " +
  "text-[12.5px] font-semibold text-heading/70 backdrop-blur-md transition-all duration-200 " +
  "hover:border-primary/40 hover:bg-white hover:text-heading disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:border-slate-200/80 disabled:hover:bg-white/80 " +
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50";

const PRIMARY_BUTTON =
  "inline-flex items-center justify-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-[12.5px] font-semibold text-white shadow-sm " +
  "transition-all duration-200 hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50 " +
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 focus-visible:ring-offset-2";

function Field({ label, id, children }: { label: string; id: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-heading/45">
        {label}
      </label>
      {children}
    </div>
  );
}

// Option lists come from MongoDB (GET /api/super-admin/reports?type=options);
// the status list is fixed per report (STATUS_OPTIONS).
function SelectField({
  label,
  id,
  value,
  options,
  onChange,
}: {
  label: string;
  id: string;
  value: string;
  options: SelectOption[];
  onChange: (value: string) => void;
}) {
  return (
    <Field label={label} id={id}>
      <div className="relative">
        <select
          id={id}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className={cn(FIELD, "appearance-none pr-8")}
        >
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
        <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-heading/50" />
      </div>
    </Field>
  );
}

const ALL_OPTION: SelectOption = { value: "all", label: "All" };
const toOptions = (values: string[]): SelectOption[] => [
  ALL_OPTION,
  ...values.map((v) => ({ value: v, label: v })),
];

const STATUS_BADGE: Record<string, string> = {
  present: "bg-emerald-50 text-emerald-700 ring-emerald-200/70",
  active: "bg-emerald-50 text-emerald-700 ring-emerald-200/70",
  late: "bg-amber-50 text-amber-700 ring-amber-200/70",
  "partially occupied": "bg-amber-50 text-amber-700 ring-amber-200/70",
  absent: "bg-red-50 text-red-600 ring-red-200/70",
  full: "bg-primary/10 text-primary ring-primary/20",
  available: "bg-slate-100 text-slate-600 ring-slate-200/80",
  inactive: "bg-slate-100 text-slate-600 ring-slate-200/80",
};

function StatusBadge({ label }: { label: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-1 text-[11.5px] font-semibold ring-1 ring-inset",
        STATUS_BADGE[label.toLowerCase()] ?? "bg-slate-100 text-slate-600 ring-slate-200/80"
      )}
    >
      {label}
    </span>
  );
}

function StateMessage({
  icon,
  title,
  description,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-primary/25 bg-white/50 px-4 py-14 text-center">
      <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">{icon}</span>
      <div>
        <p className="text-[15px] font-semibold text-heading">{title}</p>
        <p className="mt-1 max-w-md text-[12.5px] font-medium text-heading/50">{description}</p>
      </div>
      {children}
    </div>
  );
}

function PreviewSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading report" className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="sa-student-action-btn h-[74px] animate-pulse rounded-2xl border border-slate-200/80 bg-white/80" />
        ))}
      </div>
      {Array.from({ length: 5 }).map((_, i) => (
        <div key={i} className="h-9 animate-pulse rounded-xl bg-slate-200/50" />
      ))}
    </div>
  );
}

function SummaryCards({ items }: { items: ReportSummaryItem[] }) {
  const cols = items.length === 4 ? "xl:grid-cols-4" : items.length === 3 ? "xl:grid-cols-3" : "xl:grid-cols-6";
  return (
    <div className={cn("grid grid-cols-2 gap-3 md:grid-cols-3", cols)}>
      {items.map((item) => (
        <div
          key={item.id}
          className="sa-student-action-btn min-w-0 rounded-2xl border border-slate-200/80 bg-white/80 p-3.5 backdrop-blur-md"
        >
          <p className="truncate text-[11px] font-semibold uppercase tracking-wide text-heading/45">{item.label}</p>
          <p className="mt-1.5 text-[22px] font-bold leading-tight tracking-tight text-heading">{item.value}</p>
          {item.caption && <p className="mt-0.5 truncate text-[11.5px] font-medium text-heading/45">{item.caption}</p>}
        </div>
      ))}
    </div>
  );
}

function ReportBody({
  report,
  error,
  isFetching,
  page,
  onPage,
  onRetry,
}: {
  report: ReportResponse;
  error: string | null;
  isFetching: boolean;
  page: number;
  onPage: (page: number) => void;
  onRetry: () => void;
}) {
  const { table, pagination, summary } = report;
  const groups = Array.from(new Set(summary.map((i) => i.group ?? "")));
  const paged = report.type !== "overall";
  const rangeStart = pagination.total === 0 ? 0 : (pagination.page - 1) * pagination.limit + 1;
  const rangeEnd = Math.min(pagination.page * pagination.limit, pagination.total);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5 text-[12.5px] font-medium text-heading/55">
        <p>
          <span className="font-semibold text-heading/70">{report.title}</span> · generated {report.generatedAt}
        </p>
        <ul className="flex flex-wrap gap-1.5" aria-label="Applied filters">
          {report.appliedFilters.length === 0 ? (
            <li className="rounded-full bg-white/70 px-2.5 py-1 text-[11.5px] ring-1 ring-inset ring-slate-200/80">
              No filters
            </li>
          ) : (
            report.appliedFilters.map((f) => (
              <li key={f.label} className="rounded-full bg-white/70 px-2.5 py-1 text-[11.5px] ring-1 ring-inset ring-slate-200/80">
                {f.label}: <span className="font-semibold text-heading/80">{f.value}</span>
              </li>
            ))
          )}
        </ul>
      </div>

      {report.isEmpty ? (
        <StateMessage
          icon={<FileBarChart className="h-5 w-5" />}
          title="No data found"
          description="There are no records in the database for the selected report and filters. Try changing or resetting the filters."
        />
      ) : (
        <div className={cn("flex flex-col gap-4 transition-opacity duration-200", isFetching && "opacity-60")}>
          {error && (
            <p
              role="alert"
              className="flex flex-wrap items-center gap-2 rounded-xl border border-red-200/70 bg-red-50/70 px-3.5 py-2.5 text-[12.5px] font-medium text-red-600"
            >
              {error}
              <button type="button" onClick={onRetry} className="font-semibold underline underline-offset-2">
                Try again
              </button>
            </p>
          )}

          {groups.map((group) => (
            <div key={group || "summary"} className="flex flex-col gap-2">
              {group && <h3 className="text-[12.5px] font-semibold text-heading/70">{group}</h3>}
              <SummaryCards items={summary.filter((i) => (i.group ?? "") === group)} />
            </div>
          ))}

          {report.notes.length > 0 && (
            <ul className="flex flex-col gap-1.5 rounded-xl border border-amber-200/70 bg-amber-50/60 px-3.5 py-2.5 text-[12px] font-medium text-amber-800">
              {report.notes.map((note) => (
                <li key={note}>{note}</li>
              ))}
            </ul>
          )}

          {table && (
            <div className="flex flex-col gap-2">
              {table.title && <h3 className="text-[12.5px] font-semibold text-heading/70">{table.title}</h3>}
              <div className="overflow-x-auto rounded-2xl border border-slate-200/80 bg-white/60">
                <table className="w-full min-w-[640px] border-collapse text-left text-[12.5px]">
                  <thead>
                    <tr className="border-b border-heading/[0.06] bg-white/60">
                      {table.columns.map((col) => (
                        <th
                          key={col.key}
                          scope="col"
                          className={cn(
                            "whitespace-nowrap px-3.5 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-heading/45",
                            col.align === "right" && "text-right"
                          )}
                        >
                          {col.label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {table.rows.length === 0 ? (
                      <tr>
                        <td colSpan={table.columns.length} className="px-3.5 py-8 text-center font-medium text-heading/50">
                          No rows match the selected filters.
                        </td>
                      </tr>
                    ) : (
                      table.rows.map((row, i) => (
                        <tr key={i} className="border-b border-heading/[0.05] last:border-0">
                          {table.columns.map((col) => {
                            const cell = row[col.key];
                            return (
                              <td
                                key={col.key}
                                className={cn(
                                  "px-3.5 py-2.5 font-medium text-heading/80",
                                  col.align === "right" && "text-right tabular-nums"
                                )}
                              >
                                {cell === null || cell === undefined || cell === "" ? (
                                  <span className="text-heading/35">—</span>
                                ) : col.kind === "status" ? (
                                  <StatusBadge label={String(cell)} />
                                ) : (
                                  cell
                                )}
                              </td>
                            );
                          })}
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              {paged && (
                <div className="flex flex-col items-center justify-between gap-3 border-t border-heading/[0.06] pt-3 sm:flex-row">
                  <p className="text-[12.5px] font-medium text-heading/50">
                    Showing {rangeStart}–{rangeEnd} of {pagination.total.toLocaleString("en-IN")}
                  </p>
                  {pagination.totalPages > 1 && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onPage(Math.max(1, page - 1))}
                        disabled={page <= 1 || isFetching}
                        className={GLASS_BUTTON}
                      >
                        <ChevronLeft className="h-3.5 w-3.5" />
                        Previous
                      </button>
                      <span className="px-1 text-[12.5px] font-semibold text-heading/60">
                        {pagination.page} / {pagination.totalPages}
                      </span>
                      <button
                        type="button"
                        onClick={() => onPage(Math.min(pagination.totalPages, page + 1))}
                        disabled={page >= pagination.totalPages || isFetching}
                        className={GLASS_BUTTON}
                      >
                        Next
                        <ChevronRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

const EXPORT_BUTTONS = [
  { id: "pdf", label: "Download PDF", Icon: FileText },
  { id: "excel", label: "Export Excel", Icon: FileSpreadsheet },
  { id: "csv", label: "Export CSV", Icon: Table2 },
  { id: "print", label: "Print", Icon: Printer },
];

export function SuperAdminGenerateReport() {
  const [categoryId, setCategoryId] = useState<ReportCategoryId>("attendance");
  const [filters, setFilters] = useState<ReportFilterValues>(DEFAULT_REPORT_FILTERS);
  const [options, setOptions] = useState<ReportOptions | null>(null);
  // `applied` is the snapshot of report + filters the preview was requested
  // with, so paging never picks up filter edits that were not previewed yet.
  const [applied, setApplied] = useState<{ type: ReportCategoryId; filters: ReportFilterValues } | null>(null);
  const [page, setPage] = useState(1);
  const [report, setReport] = useState<ReportResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isFetching, setIsFetching] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  // Dropdown options (blocks / departments / years) from MongoDB. If this
  // fails the dropdowns simply stay at "All"; previews still work.
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/super-admin/reports?type=options", {
      credentials: "include",
      cache: "no-store",
      signal: controller.signal,
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((body) => {
        if (body && Array.isArray(body.blocks)) setOptions(body as ReportOptions);
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, []);

  // Load the preview whenever a preview is requested, the page changes, or Try again is pressed.
  useEffect(() => {
    if (!applied) return;
    const controller = new AbortController();
    const cat = REPORT_CATEGORIES.find((c) => c.id === applied.type);

    async function load() {
      setIsFetching(true);
      setError(null);
      try {
        const params = new URLSearchParams({ type: applied!.type, page: String(page) });
        for (const key of cat?.filters ?? []) {
          const value = applied!.filters[key];
          if (value && value !== "all") params.set(key, value);
        }
        const res = await fetch(`/api/super-admin/reports?${params.toString()}`, {
          credentials: "include",
          cache: "no-store",
          signal: controller.signal,
        });
        const body = await res.json().catch(() => null);
        if (!res.ok) {
          throw new Error(
            (body && typeof body.message === "string" && body.message) ||
              "Unable to load the report. Please try again."
          );
        }
        setReport(body as ReportResponse);
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setError(err instanceof Error ? err.message : "Unable to load the report. Please try again.");
      } finally {
        if (!controller.signal.aborted) setIsFetching(false);
      }
    }

    void load();
    return () => controller.abort();
  }, [applied, page, reloadKey]);

  const clearPreview = useCallback(() => {
    setApplied(null);
    setReport(null);
    setError(null);
    setIsFetching(false);
    setPage(1);
  }, []);

  function requestPreview() {
    setReport(null);
    setPage(1);
    setApplied({ type: categoryId, filters });
    setReloadKey((k) => k + 1);
  }

  const category = useMemo(
    () => REPORT_CATEGORIES.find((c) => c.id === categoryId) ?? (REPORT_CATEGORIES[0] as ReportCategory),
    [categoryId]
  );

  const dateRangeInvalid =
    category.filters.includes("dateFrom") &&
    category.filters.includes("dateTo") &&
    !!filters.dateFrom &&
    !!filters.dateTo &&
    filters.dateFrom > filters.dateTo;

  const filtersChanged = (Object.keys(DEFAULT_REPORT_FILTERS) as ReportFilterKey[]).some(
    (key) => filters[key] !== DEFAULT_REPORT_FILTERS[key]
  );

  function updateFilter(key: ReportFilterKey, value: string) {
    setFilters((current) => ({ ...current, [key]: value }));
    clearPreview();
  }

  function selectCategory(id: ReportCategoryId) {
    setCategoryId(id);
    setFilters(DEFAULT_REPORT_FILTERS); // each report has its own filter set
    clearPreview();
  }

  function resetFilters() {
    setFilters(DEFAULT_REPORT_FILTERS);
    clearPreview();
  }

  function renderFilter(key: ReportFilterKey) {
    const id = `report-filter-${key}`;
    if (key === "dateFrom" || key === "dateTo") {
      return (
        <Field key={key} label={FILTER_LABELS[key]} id={id}>
          <input
            id={id}
            type="date"
            value={filters[key]}
            onChange={(e) => updateFilter(key, e.target.value)}
            className={FIELD}
          />
        </Field>
      );
    }
    const choices: SelectOption[] =
      key === "status"
        ? STATUS_OPTIONS[categoryId] ?? [ALL_OPTION]
        : key === "block"
          ? toOptions(options?.blocks ?? [])
          : key === "department"
            ? toOptions(options?.departments ?? [])
            : toOptions(options?.years ?? []);
    return (
      <SelectField
        key={key}
        label={FILTER_LABELS[key]}
        id={id}
        value={filters[key]}
        options={choices}
        onChange={(v) => updateFilter(key, v)}
      />
    );
  }

  return (
    <div className="flex w-full flex-col gap-4 pt-4 xl:gap-5 xl:pt-5">
      {/* Page header */}
      <div>
        <h1 className="text-[22px] font-semibold text-heading xl:text-[28px]">Generate Report</h1>
        <p className="mt-1 text-[13px] font-medium text-heading/55">
          Choose a report type, set the filters, then preview and export it.
        </p>
        <nav aria-label="Breadcrumb" className="mt-1.5">
          <ol className="flex items-center gap-1.5 text-[12.5px] font-medium text-heading/45">
            <li>
              <Link href="/dashboard/super-admin" className="transition-colors hover:text-primary">
                Dashboard
              </Link>
            </li>
            <ChevronRight className="h-3.5 w-3.5 shrink-0" aria-hidden />
            <li>Reports</li>
            <ChevronRight className="h-3.5 w-3.5 shrink-0" aria-hidden />
            <li aria-current="page" className="text-heading/70">
              Generate Report
            </li>
          </ol>
        </nav>
      </div>

      {/* Report type cards */}
      <div
        role="radiogroup"
        aria-label="Report type"
        className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-5 xl:gap-4"
      >
        {REPORT_CATEGORIES.map((c) => {
          const Icon = CATEGORY_ICONS[c.icon];
          const selected = c.id === categoryId;
          return (
            <button
              key={c.id}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => selectCategory(c.id)}
              className={cn(
                "group relative flex flex-col items-start gap-3 overflow-hidden rounded-[22px] sa-dashboard-card sa-dashboard-card--stat border bg-white/70 p-4 text-left backdrop-blur-[20px] transition-all duration-300 ease-out",
                "hover:-translate-y-1 hover:border-white hover:shadow-xl xl:p-5",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50",
                selected ? "border-primary/50 ring-2 ring-primary/30" : "border-white/60"
              )}
            >
              <div className="pointer-events-none absolute -right-6 -top-6 h-20 w-20 rounded-full bg-primary/10 blur-xl transition-all duration-500 group-hover:scale-150 group-hover:bg-primary/15" />
              <span
                className={cn(
                  "relative z-10 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition-colors",
                  selected ? "bg-primary text-white" : "bg-primary/10 text-primary"
                )}
              >
                <Icon className="h-[18px] w-[18px]" />
              </span>
              <div className="relative z-10">
                <p className="text-[14px] font-semibold text-heading">{c.title}</p>
                <p className="mt-1 text-[12px] font-medium leading-snug text-heading/50">{c.description}</p>
              </div>
            </button>
          );
        })}
      </div>

      {/* Filters + actions */}
      <DashboardCard
        title="Report Filters"
        subtitle={category.title}
        icon={<SlidersHorizontal className="h-[18px] w-[18px]" />}
        className="sa-dashboard-card sa-dashboard-card--pearl"
        bodyClassName="px-[15px] pb-4 pt-4 sm:px-[19px] sm:pb-5"
      >
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
            {category.filters.map(renderFilter)}
          </div>

          {dateRangeInvalid && (
            <p
              role="alert"
              className="rounded-xl border border-red-200/70 bg-red-50/70 px-3.5 py-2.5 text-[12.5px] font-medium text-red-600"
            >
              The From Date must be on or before the To Date.
            </p>
          )}

          <div className="flex flex-col gap-3 border-t border-heading/[0.06] pt-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={requestPreview}
                disabled={dateRangeInvalid || isFetching}
                className={PRIMARY_BUTTON}
              >
                <Eye className="h-3.5 w-3.5" />
                Preview Report
              </button>
              <button type="button" onClick={resetFilters} disabled={!filtersChanged} className={GLASS_BUTTON}>
                <RotateCcw className="h-3.5 w-3.5" />
                Reset
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {EXPORT_BUTTONS.map(({ id, label, Icon }) => (
                <button
                  key={id}
                  type="button"
                  disabled
                  title="Export is added in a later phase"
                  className={GLASS_BUTTON}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </DashboardCard>

      {/* Report preview */}
      <DashboardCard
        title="Report Preview"
        subtitle={category.title}
        icon={<Eye className="h-[18px] w-[18px]" />}
        className="sa-dashboard-card sa-dashboard-card--lilac"
        bodyClassName="px-[15px] pb-4 pt-4 sm:px-[19px] sm:pb-5"
      >
        <div aria-live="polite">
          {!applied ? (
            <StateMessage
              icon={<FileBarChart className="h-5 w-5" />}
              title="No report previewed yet"
              description="Choose a report type, set the filters and select Preview Report."
            />
          ) : !report && !error ? (
            <PreviewSkeleton />
          ) : !report && error ? (
            <StateMessage
              icon={<AlertTriangle className="h-5 w-5" />}
              title="Couldn't load the report"
              description={error}
            >
              <button type="button" onClick={() => setReloadKey((k) => k + 1)} className={GLASS_BUTTON}>
                Try again
              </button>
            </StateMessage>
          ) : report ? (
            <ReportBody
              report={report}
              error={error}
              isFetching={isFetching}
              page={page}
              onPage={setPage}
              onRetry={() => setReloadKey((k) => k + 1)}
            />
          ) : null}
        </div>
      </DashboardCard>
    </div>
  );
}
