"use client";

// Phase 1 store: ONE shared list of maintenance requests, kept in this browser's
// localStorage (Student and Warden pages in the same browser share it). No server,
// no database. Phase 2: replace this hook with API calls.
import { useSyncExternalStore } from "react";
import {
  FINAL_STATUSES,
  TRANSITIONS,
  sampleRequests,
  type MaintCategory,
  type MaintPriority,
  type MaintRequest,
  type MaintStatus,
} from "@/lib/maintenance";

const KEY = "oasys:maintenance-preview";
const listeners = new Set<() => void>();
let cache: MaintRequest[] | null = null;

function load(): MaintRequest[] {
  try {
    const saved = JSON.parse(window.localStorage.getItem(KEY) ?? "null");
    if (Array.isArray(saved)) return saved as MaintRequest[];
  } catch {
    // Storage blocked or corrupt: use the sample requests.
  }
  return sampleRequests();
}

function write(requests: MaintRequest[]) {
  cache = requests;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(requests));
  } catch {
    // The change still applies until the page is reloaded.
  }
  listeners.forEach((notify) => notify());
}

function subscribe(notify: () => void) {
  listeners.add(notify);
  const onStorage = (event: StorageEvent) => {
    if (event.key === KEY) {
      cache = null;
      notify();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(notify);
    window.removeEventListener("storage", onStorage);
  };
}

const snapshot = () => (cache ??= load());

export interface Actor {
  kind: "student" | "warden";
  id: string;
  name: string;
  registerNumber: string | null;
}

export interface NewRequest {
  title: string;
  category: MaintCategory;
  description: string;
  priority: MaintPriority;
  block: string;
  room: string | null;
}

type Result = { ok: true } | { ok: false; error: string };

/** Applies one status change if the lifecycle allows it. */
function move(id: string, to: MaintStatus, by: string, change: (r: MaintRequest) => Partial<MaintRequest>, note?: string): Result {
  const all = snapshot();
  const request = all.find((r) => r.id === id);
  if (!request) return { ok: false, error: "This request no longer exists." };
  if (!TRANSITIONS[request.status].includes(to)) {
    return { ok: false, error: "This request has already changed. Review its latest status." };
  }
  const at = new Date().toISOString();
  const next: MaintRequest = {
    ...request,
    ...change(request),
    status: to,
    updatedAt: at,
    completedAt: FINAL_STATUSES.includes(to) ? at : null,
    history: [...request.history, { status: to, at, by, ...(note ? { note } : {}) }],
  };
  write(all.map((r) => (r.id === id ? next : r)));
  return { ok: true };
}

export function useMaintenance() {
  // null while server rendering and until the browser has loaded the requests.
  const requests = useSyncExternalStore(subscribe, snapshot, () => null);

  return {
    requests,

    /** Student or Warden creates a request. Starts as Submitted. */
    create(input: NewRequest, creator: Actor): string {
      const all = snapshot();
      const next = Math.max(1000, ...all.map((r) => Number(r.id.replace("MR-", "")) || 0)) + 1;
      const at = new Date().toISOString();
      const request: MaintRequest = {
        ...input,
        id: `MR-${next}`,
        status: "submitted",
        createdBy: creator,
        createdAt: at,
        updatedAt: at,
        completedAt: null,
        remarks: null,
        rejectionReason: null,
        resolutionNote: null,
        history: [{ status: "submitted", at, by: creator.name }],
      };
      write([request, ...all]);
      return request.id;
    },

    startWork: (id: string, warden: string) => move(id, "in_progress", warden, () => ({})),
    resolve: (id: string, warden: string, note: string) => move(id, "resolved", warden, () => ({ resolutionNote: note }), note),
    reject: (id: string, warden: string, reason: string) => move(id, "rejected", warden, () => ({ rejectionReason: reason }), reason),

    /** A Student may cancel only their own request, and only while it is Submitted. */
    cancel(id: string, studentId: string): Result {
      const request = snapshot().find((r) => r.id === id);
      if (!request || request.createdBy.kind !== "student" || request.createdBy.id !== studentId) {
        return { ok: false, error: "You can only cancel your own requests." };
      }
      return move(id, "cancelled", request.createdBy.name, () => ({}));
    },

    /** Remarks can be added or updated while the request is open. */
    addRemarks(id: string, warden: string, text: string): Result {
      const all = snapshot();
      const request = all.find((r) => r.id === id);
      if (!request) return { ok: false, error: "This request no longer exists." };
      if (FINAL_STATUSES.includes(request.status)) return { ok: false, error: "This request is closed." };
      const at = new Date().toISOString();
      write(
        all.map((r) =>
          r.id === id ? { ...r, remarks: text, updatedAt: at, history: [...r.history, { status: r.status, at, by: warden, note: text }] } : r
        )
      );
      return { ok: true };
    },
  };
}
