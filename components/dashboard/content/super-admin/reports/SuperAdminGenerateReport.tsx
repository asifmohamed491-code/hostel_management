// SuperAdminGenerateReport.tsx — "Generate Report" page (Super Admin dashboard
// -> Quick Actions -> Generate Report).
//
// PHASE 1 — FRONTEND UI ONLY. This component has no data fetching and shows
// no statistics. It provides: header + breadcrumb, the five report category
// cards, a filter panel, action buttons and a report preview shell.
// Phase 2 connects the filters and preview to MongoDB; later phases add each
// report's data and the PDF / Excel / CSV / Print outputs. The export buttons
// are rendered but disabled until then.
"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  ChevronDown,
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
  type ReportCategory,
  type ReportCategoryId,
  type ReportFilterKey,
  type ReportFilterValues,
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

// Option lists for block / department / year / status come from MongoDB in
// Phase 2. Until then each select offers only its "All" default.
function SelectField({
  label,
  id,
  value,
  onChange,
}: {
  label: string;
  id: string;
  value: string;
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
          <option value="all">All</option>
        </select>
        <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-heading/50" />
      </div>
    </Field>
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
  const [previewRequested, setPreviewRequested] = useState(false);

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
    setPreviewRequested(false);
  }

  function selectCategory(id: ReportCategoryId) {
    setCategoryId(id);
    setFilters(DEFAULT_REPORT_FILTERS); // each report has its own filter set
    setPreviewRequested(false);
  }

  function resetFilters() {
    setFilters(DEFAULT_REPORT_FILTERS);
    setPreviewRequested(false);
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
    return (
      <SelectField
        key={key}
        label={FILTER_LABELS[key]}
        id={id}
        value={filters[key]}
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
                onClick={() => setPreviewRequested(true)}
                disabled={dateRangeInvalid}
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
                  title="Available once report data is connected"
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
        <div
          aria-live="polite"
          className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-primary/25 bg-white/50 px-4 py-14 text-center"
        >
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
            <FileBarChart className="h-5 w-5" />
          </span>
          <div>
            <p className="text-[15px] font-semibold text-heading">
              {previewRequested ? `${category.title} preview` : "No report previewed yet"}
            </p>
            <p className="mt-1 max-w-md text-[12.5px] font-medium text-heading/50">
              {previewRequested
                ? "Report data is not connected yet. The live preview table will appear here once the report is linked to the database."
                : "Choose a report type, set the filters and select Preview Report."}
            </p>
          </div>
        </div>
      </DashboardCard>
    </div>
  );
}
