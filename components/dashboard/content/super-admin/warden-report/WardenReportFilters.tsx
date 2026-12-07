"use client";

// WardenReportFilters.tsx — search box + Hostel Block / Status filters + reset.
// Same glass controls as the Student Report filters (StudentFilters.tsx).
import { ChevronDown, RotateCcw, Search, X } from "lucide-react";

import {
  WARDEN_STATUS_OPTIONS,
  type WardenReportFilters as Filters,
  type WardenStatusFilter,
} from "@/lib/super-admin-warden-report";

interface WardenReportFiltersProps {
  filters: Filters;
  blocks: string[];
  active: boolean;
  onChange: (patch: Partial<Filters>) => void;
  onReset: () => void;
}

const SELECT =
  "sa-student-action-btn w-full appearance-none rounded-xl border border-slate-200/80 bg-white/80 py-2 pl-3 pr-8 text-[12.5px] font-medium text-heading " +
  "backdrop-blur-md focus:border-primary/40 focus:outline-none focus:ring-2 focus:ring-primary/30";

function Field({ label, id, children }: { label: string; id: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-heading/45">
        {label}
      </label>
      <div className="relative">
        {children}
        <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-heading/50" />
      </div>
    </div>
  );
}

export function WardenReportFilters({ filters, blocks, active, onChange, onReset }: WardenReportFiltersProps) {
  return (
    <div className="flex flex-col gap-3">
      <label className="relative block w-full">
        <span className="sr-only">Search wardens</span>
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-heading/40" />
        <input
          type="search"
          value={filters.query}
          onChange={(e) => onChange({ query: e.target.value })}
          placeholder="Search by warden name or email"
          maxLength={80}
          className="sa-student-action-btn w-full rounded-xl border border-slate-200/80 bg-white/80 py-2.5 pl-9 pr-9 text-[12px] font-medium text-heading backdrop-blur-md placeholder:text-heading/40 sm:text-[13px] focus:border-primary/40 focus:outline-none focus:ring-2 focus:ring-primary/30 [&::-webkit-search-cancel-button]:hidden"
        />
        {filters.query && (
          <button
            type="button"
            onClick={() => onChange({ query: "" })}
            aria-label="Clear search"
            className="absolute right-2.5 top-1/2 flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded-full text-heading/40 transition-colors hover:bg-primary/10 hover:text-primary"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </label>

      <div className="grid grid-cols-2 items-end gap-2.5 sm:grid-cols-3 xl:grid-cols-[repeat(2,minmax(0,16rem))_auto]">
        <Field label="Hostel Block" id="warden-filter-block">
          <select
            id="warden-filter-block"
            value={filters.block}
            onChange={(e) => onChange({ block: e.target.value })}
            className={SELECT}
          >
            <option value="all">All</option>
            {blocks.map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Status" id="warden-filter-status">
          <select
            id="warden-filter-status"
            value={filters.status}
            onChange={(e) => onChange({ status: e.target.value as WardenStatusFilter })}
            className={SELECT}
          >
            {WARDEN_STATUS_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </Field>
        <button
          type="button"
          onClick={onReset}
          disabled={!active}
          className="sa-student-action-btn col-span-2 inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200/80 bg-white/80 px-3 py-2 text-[12.5px] font-semibold text-heading/70 backdrop-blur-md transition-all duration-200 hover:border-primary/40 hover:bg-white hover:text-heading focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 disabled:cursor-not-allowed disabled:opacity-50 sm:col-span-1"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Reset filters
        </button>
      </div>
    </div>
  );
}
