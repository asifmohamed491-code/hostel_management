"use client";

// Pieces shared by the Occupancy and Maintenance report pages.
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, ChevronRight as Crumb, FileSpreadsheet, FileText, Info, Loader2, RefreshCw, type LucideIcon } from "lucide-react";

import { GLASS } from "@/components/dashboard/content/rules/RulesParts";

export { FIELD, GLASS, PRIMARY } from "@/components/dashboard/content/rules/RulesParts";

/** Loads preview data after mount (so dates match the viewer's clock) and re-creates it on Refresh. */
export function usePreview<T>(build: () => T) {
  const [data, setData] = useState<T | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [at, setAt] = useState<Date | null>(null);

  useEffect(() => {
    setData(build());
    setAt(new Date());
    // build is a stable module function
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const refresh = useCallback(() => {
    setRefreshing(true);
    window.setTimeout(() => {
      setData(build());
      setAt(new Date());
      setRefreshing(false);
    }, 500);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return { data, refreshing, refresh, at };
}

export function ReportHeader({
  title,
  subtitle,
  at,
  refreshing,
  onRefresh,
  onExport,
  exporting,
  disabled,
}: {
  title: string;
  subtitle: string;
  at: Date | null;
  refreshing: boolean;
  onRefresh: () => void;
  onExport: (format: "pdf" | "xlsx") => void;
  exporting: "pdf" | "xlsx" | null;
  disabled: boolean;
}) {
  return (
    <>
      <div className="flex flex-col gap-3 xl:flex-row xl:items-end xl:justify-between">
        <div>
          <h1 className="text-[22px] font-semibold text-heading xl:text-[28px]">{title}</h1>
          <p className="mt-1 text-[13px] font-medium text-heading/55">{subtitle}</p>
          <nav aria-label="Breadcrumb" className="mt-1.5 flex items-center gap-1.5 text-[12.5px] font-medium text-heading/45">
            <Link href="/dashboard/warden" className="hover:text-primary">
              Dashboard
            </Link>
            <Crumb className="h-3.5 w-3.5" aria-hidden />
            <span>Reports</span>
            <Crumb className="h-3.5 w-3.5" aria-hidden />
            <span aria-current="page" className="text-heading/70">
              {title}
            </span>
          </nav>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={GLASS} onClick={onRefresh} disabled={refreshing}>
            {refreshing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
            Refresh
          </button>
          <button type="button" className={GLASS} onClick={() => onExport("pdf")} disabled={disabled || exporting !== null}>
            {exporting === "pdf" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileText className="h-3.5 w-3.5" />}
            Export PDF
          </button>
          <button type="button" className={GLASS} onClick={() => onExport("xlsx")} disabled={disabled || exporting !== null}>
            {exporting === "xlsx" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileSpreadsheet className="h-3.5 w-3.5" />}
            Export Excel
          </button>
        </div>
      </div>
      <p role="note" className="flex items-start gap-2 rounded-xl border border-amber-300/70 bg-amber-50/90 px-3.5 py-2.5 text-[12.5px] font-semibold text-amber-800">
        <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
        Preview only: demo data, not connected to the hostel database.
        {at && <span className="font-medium"> Generated {at.toLocaleTimeString("en-IN")}.</span>}
      </p>
    </>
  );
}

export interface Stat {
  label: string;
  value: string | number;
  caption: string;
  Icon: LucideIcon;
}

export function StatCards({ stats, columns = "xl:grid-cols-6" }: { stats: Stat[]; columns?: string }) {
  return (
    <div className={`grid grid-cols-2 gap-3.5 md:grid-cols-3 ${columns}`}>
      {stats.map(({ label, value, caption, Icon }) => (
        <div key={label} className="sa-dashboard-card sa-dashboard-card--stat rounded-[22px] border border-white/60 bg-white/70 p-4 backdrop-blur-[20px]">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-heading/45">{label}</p>
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <Icon className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-2 text-2xl font-bold text-heading">{value}</p>
          <p className="text-[12px] font-medium text-heading/50">{caption}</p>
        </div>
      ))}
    </div>
  );
}

export function Pager({ page, pages, onPage }: { page: number; pages: number; onPage: (p: number) => void }) {
  if (pages <= 1) return null;
  return (
    <div className="flex items-center justify-center gap-2">
      <button type="button" className={GLASS} disabled={page <= 1} onClick={() => onPage(page - 1)}>
        <ChevronLeft className="h-3.5 w-3.5" />
        Previous
      </button>
      <span className="px-1 text-[12.5px] font-semibold text-heading/60">
        {page} / {pages}
      </span>
      <button type="button" className={GLASS} disabled={page >= pages} onClick={() => onPage(page + 1)}>
        Next
        <ChevronRight className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}

export const ReportSkeleton = () => (
  <div aria-busy="true" aria-label="Loading report" className="flex flex-col gap-4 pt-4">
    <div className="h-24 animate-pulse rounded-[22px] bg-white/50" />
    <div className="h-72 animate-pulse rounded-[22px] bg-white/50" />
  </div>
);

export const EmptyNote = ({ children }: { children: React.ReactNode }) => (
  <p className="py-10 text-center text-[13px] font-medium text-heading/50">{children}</p>
);
