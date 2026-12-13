"use client";

// Maintenance requests from the API (MongoDB). Student hooks read only the signed-in
// Student's own requests; Warden hooks read the global list. Every change reloads.
import { useLiveJson } from "@/hooks/useLiveJson";
import type { MaintListResponse, MaintRequest, StudentMaintResponse } from "@/lib/maintenance";

export interface Failure {
  message: string;
  status: number;
  field?: string;
}

async function send(url: string, method: string, body?: object): Promise<{ failure: Failure | null; request?: MaintRequest }> {
  try {
    const res = await fetch(url, {
      method,
      credentials: "include",
      headers: body ? { "Content-Type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await res.json().catch(() => null);
    if (res.ok) return { failure: null, request: data?.request };
    return { failure: { message: data?.message ?? "Something went wrong. Please try again.", status: res.status, field: data?.field } };
  } catch {
    return { failure: { message: "Network error. Please try again.", status: 0 } };
  }
}

export interface NewStudentRequest {
  title: string;
  category: string;
  description: string;
  priority: string;
  clientToken: string;
}

export function useStudentMaintenance() {
  const live = useLiveJson<StudentMaintResponse>("/api/student/maintenance");
  return {
    ...live,
    async create(values: NewStudentRequest) {
      const result = await send("/api/student/maintenance", "POST", values);
      live.reload();
      return result;
    },
    async cancel(id: string, version: number) {
      const result = await send(`/api/student/maintenance/${id}/cancel`, "POST", { version });
      live.reload();
      return result.failure;
    },
  };
}

export function useStudentRequest(id: string | null) {
  return useLiveJson<{ request: MaintRequest }>(id ? `/api/student/maintenance/${id}` : null);
}

export interface WardenFilters {
  query: string;
  category: string;
  block: string;
  priority: string;
  status: string;
  sort: string;
  from: string;
  to: string;
}

export function useWardenMaintenance(view: "open" | "history", filters: WardenFilters, page: number) {
  const params = new URLSearchParams({ view, page: String(page), limit: "20", query: filters.query, sort: filters.sort });
  for (const key of ["category", "block", "priority", "status"] as const) if (filters[key] !== "all") params.set(key, filters[key]);
  if (view === "history") {
    if (filters.from) params.set("from", filters.from);
    if (filters.to) params.set("to", filters.to);
  }
  const live = useLiveJson<MaintListResponse>(`/api/maintenance?${params}`);
  return {
    ...live,
    async create(values: { title: string; category: string; description: string; priority: string; block: string; room: string | null; clientToken: string }) {
      const result = await send("/api/maintenance", "POST", values);
      live.reload();
      return result;
    },
  };
}

/** A Warden creates a request (no list needed on the New Request page). */
export function createWardenRequest(values: { title: string; category: string; description: string; priority: string; block: string; room: string | null; clientToken: string }) {
  return send("/api/maintenance", "POST", values);
}

export function useWardenRequest(id: string) {
  const live = useLiveJson<{ request: MaintRequest }>(`/api/maintenance/${id}`);
  return {
    ...live,
    /** action: start | resolve | reject | remarks. Reloads afterwards, also after a failure. */
    async act(action: "start" | "resolve" | "reject" | "remarks", version: number, note?: string) {
      const result = await send(`/api/maintenance/${id}/${action}`, "POST", note === undefined ? { version } : { version, note });
      live.reload();
      return result.failure;
    },
  };
}

export function useMaintenanceBlocks() {
  const { data } = useLiveJson<{ blocks: string[] }>("/api/maintenance/blocks");
  return data?.blocks ?? null;
}
