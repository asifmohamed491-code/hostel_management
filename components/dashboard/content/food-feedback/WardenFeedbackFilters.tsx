"use client";

// Search and filters for the Warden page. One search box matches student name, register number or
// feedback ID. Everything on the page (cards, charts and table) is built from the filtered list.
import { Select } from "@/components/ThemedSelect";
import { RotateCcw, Search } from "lucide-react";

import { FIELD, GLASS } from "@/components/dashboard/content/food-feedback/FeedbackParts";
import {
  NO_FILTERS,
  STATUSES,
  STATUS_LABEL,
  hasActiveFilters,
  type FeedbackFilters,
} from "@/lib/food-feedback";
import { MEALS } from "@/lib/food-menu";

interface Props {
  filters: FeedbackFilters;
  onChange: (next: FeedbackFilters) => void;
  blocks: string[];
}

export function WardenFeedbackFilters({ filters, onChange, blocks }: Props) {
  const set = (patch: Partial<FeedbackFilters>) => onChange({ ...filters, ...patch });
  const rangeInvalid = !!filters.from && !!filters.to && filters.from > filters.to;

  const select = (label: string, key: keyof FeedbackFilters, options: [string, string][]) => (
    <label className="flex flex-col gap-1 text-[11px] font-semibold text-heading/50">
      {label}
      <Select value={filters[key]} onChange={(e) => set({ [key]: e.target.value })} className={FIELD}>
        {options.map(([value, text]) => (
          <option key={value} value={value}>
            {text}
          </option>
        ))}
      </Select>
    </label>
  );

  return (
    <div className="flex flex-col gap-2.5">
      <label className="relative block">
        <span className="sr-only">Search feedback</span>
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-heading/40" aria-hidden />
        <input
          type="search"
          value={filters.query}
          maxLength={60}
          onChange={(e) => set({ query: e.target.value })}
          placeholder="Search by student name, register number or feedback ID"
          className={`${FIELD} pl-9`}
        />
      </label>
      <div className="grid grid-cols-2 gap-2.5 md:grid-cols-4 2xl:grid-cols-7">
        {select("Hostel Block", "block", [["all", "All Blocks"], ...blocks.map((b) => [b, b] as [string, string])])}
        {select("Meal", "meal", [["all", "All Meals"], ...MEALS.map((m) => [m.id, m.label] as [string, string])])}
        {select("Rating", "rating", [["all", "All Ratings"], ...[5, 4, 3, 2, 1].map((n) => [String(n), `${n} ${n === 1 ? "star" : "stars"}`] as [string, string])])}
        {select("Status", "status", [["all", "All Status"], ...STATUSES.map((s) => [s, STATUS_LABEL[s]] as [string, string])])}
        <label className="flex flex-col gap-1 text-[11px] font-semibold text-heading/50">
          From date
          <input type="date" value={filters.from} max={filters.to || undefined} onChange={(e) => set({ from: e.target.value })} className={FIELD} />
        </label>
        <label className="flex flex-col gap-1 text-[11px] font-semibold text-heading/50">
          To date
          <input type="date" value={filters.to} min={filters.from || undefined} onChange={(e) => set({ to: e.target.value })} className={FIELD} />
        </label>
        <button type="button" className={`${GLASS} self-end`} disabled={!hasActiveFilters(filters)} onClick={() => onChange(NO_FILTERS)}>
          <RotateCcw className="h-3.5 w-3.5" aria-hidden />
          Reset Filters
        </button>
      </div>
      {rangeInvalid && (
        <p role="alert" className="text-[12px] font-medium text-red-500">
          The start date is after the end date, so nothing can match.
        </p>
      )}
    </div>
  );
}
