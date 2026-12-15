"use client";

// Report data from the API. Loaded when the page opens, when the tab is returned to, when
// the filters change and on Refresh; no timer (reports need not poll).
import { useLiveJson } from "@/hooks/useLiveJson";
import type { MaintenanceReportResponse, OccupancyReportResponse } from "@/lib/reports";

export function useOccupancyReport(params: URLSearchParams) {
  return useLiveJson<OccupancyReportResponse>(`/api/warden/reports/occupancy?${params}`, 0);
}

export function useMaintenanceReport(params: URLSearchParams) {
  return useLiveJson<MaintenanceReportResponse>(`/api/warden/reports/maintenance?${params}`, 0);
}

/** The complete filtered data for an export (every row, not just the visible page). */
export async function fetchAll<T>(path: string, params: URLSearchParams): Promise<T> {
  const all = new URLSearchParams(params);
  all.delete("page");
  all.set("all", "1");
  const res = await fetch(`${path}?${all}`, { credentials: "include", cache: "no-store" });
  const body = await res.json().catch(() => null);
  if (!res.ok || !body) throw new Error(body?.message ?? "Unable to prepare the export. Please try again.");
  return body as T;
}
