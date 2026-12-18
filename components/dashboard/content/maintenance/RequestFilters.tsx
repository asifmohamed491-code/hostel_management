"use client";

import { Select } from "@/components/ThemedSelect";
import { RotateCcw, Search } from "lucide-react";

import { FIELD, GLASS } from "@/components/dashboard/content/maintenance/MaintenanceParts";
import { MAINT_CATEGORIES, STATUS_LABEL, type MaintStatus } from "@/lib/maintenance";

export interface Filters {
  query: string;
  category: string;
  block: string;
  priority: string;
  status: string;
  sort: string;
  from: string;
  to: string;
}

export const NO_FILTERS: Filters = { query: "", category: "all", block: "all", priority: "all", status: "all", sort: "newest", from: "", to: "" };

interface Props {
  filters: Filters;
  onChange: (next: Filters) => void;
  blocks: string[];
  statuses: MaintStatus[];
  variant: "open" | "history";
}

export function RequestFilters({ filters, onChange, blocks, statuses, variant }: Props) {
  const set = (patch: Partial<Filters>) => onChange({ ...filters, ...patch });
  const active = JSON.stringify(filters) !== JSON.stringify(NO_FILTERS);
  const select = (label: string, key: keyof Filters, options: [string, string][]) => (
    <Select aria-label={label} value={filters[key]} onChange={(e) => set({ [key]: e.target.value })} className={FIELD}>
      {options.map(([value, text]) => (
        <option key={value} value={value}>
          {text}
        </option>
      ))}
    </Select>
  );

  return (
    <div className="flex flex-col gap-2.5">
      <label className="relative block">
        <span className="sr-only">Search requests</span>
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-heading/40" />
        <input
          type="search"
          value={filters.query}
          maxLength={60}
          onChange={(e) => set({ query: e.target.value })}
          placeholder={variant === "open" ? "Search by request ID, student, title or room" : "Search by request ID, title or name"}
          className={`${FIELD} pl-9`}
        />
      </label>
      <div className="grid grid-cols-2 gap-2.5 md:grid-cols-3 xl:grid-cols-6">
        {select("Category", "category", [["all", "All Categories"], ...MAINT_CATEGORIES.map((c) => [c, c] as [string, string])])}
        {select("Hostel block", "block", [["all", "All Blocks"], ...blocks.map((b) => [b, b] as [string, string])])}
        {variant === "open" && select("Priority", "priority", [["all", "All Priorities"], ["normal", "Normal"], ["urgent", "Urgent"]])}
        {select("Status", "status", [["all", "All Status"], ...statuses.map((s) => [s, STATUS_LABEL[s]] as [string, string])])}
        {variant === "open" && select("Sort", "sort", [["newest", "Newest first"], ["oldest", "Oldest first"]])}
        {variant === "history" && (
          <>
            <input type="date" aria-label="Completed from" value={filters.from} onChange={(e) => set({ from: e.target.value })} className={FIELD} />
            <input type="date" aria-label="Completed to" value={filters.to} onChange={(e) => set({ to: e.target.value })} className={FIELD} />
          </>
        )}
        <button type="button" className={GLASS} disabled={!active} onClick={() => onChange(NO_FILTERS)}>
          <RotateCcw className="h-3.5 w-3.5" />
          Reset
        </button>
      </div>
    </div>
  );
}
