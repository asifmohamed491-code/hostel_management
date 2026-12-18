// Food Feedback - the shared client store (Phase 2: backed by MongoDB).
//
// Student and Warden pages read the same store through useSyncExternalStore (see
// hooks/useFoodFeedback.ts). Data comes from GET /api/food-feedback: a Student
// gets only their own entries, a Warden gets every entry. Every action calls the
// API (which enforces the rules) and then puts the server's answer in the store.
//
// The list is fetched when the first page subscribes, refreshed every 30 seconds
// and when the tab regains focus (so a Warden sees new feedback and a Student
// sees replies), and dropped when no page uses it, so a different account
// signing in on the same tab never sees the previous account's data.
import type { FoodFeedback, Ratings } from "@/lib/food-feedback";
import type { MealId } from "@/lib/food-menu";

export interface StoreSnapshot {
  /** False on the server and until the first load has finished. */
  ready: boolean;
  entries: readonly FoodFeedback[];
  /** Message of the last failed load, or null. */
  error: string | null;
}

export type ActionResult<T> = { ok: true; value: T } | { ok: false; error: string };

export interface SubmitInput {
  meal: MealId;
  date: string;
  ratings: Ratings;
  comment: string;
  /** Recorded only when the entry is first created. */
  mealStart: string;
  mealEnd: string;
  menuItems: string[];
}

const EMPTY: StoreSnapshot = { ready: false, entries: [], error: null };
const REFRESH_MS = 30_000;

let snapshot: StoreSnapshot = EMPTY;
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | null = null;
let generation = 0;

function emit(next: StoreSnapshot) {
  snapshot = next;
  listeners.forEach((listener) => listener());
}

async function readMessage(res: Response) {
  const body = await res.json().catch(() => null);
  return { body, message: typeof body?.message === "string" ? body.message : "Something went wrong. Please try again." };
}

async function load() {
  const mine = generation;
  try {
    const res = await fetch("/api/food-feedback", { credentials: "include", cache: "no-store" });
    const { body, message } = await readMessage(res);
    if (mine !== generation) return;
    if (!res.ok) {
      emit({ ...snapshot, ready: true, error: message });
      return;
    }
    const entries = (body?.entries ?? []) as FoodFeedback[];
    // Same data: keep the old snapshot so nothing re-renders.
    if (snapshot.ready && !snapshot.error && JSON.stringify(entries) === JSON.stringify(snapshot.entries)) return;
    emit({ ready: true, entries, error: null });
  } catch {
    if (mine === generation) emit({ ...snapshot, ready: true, error: "Network error. Please check your connection." });
  }
}

const onFocus = () => {
  if (document.visibilityState === "visible") void load();
};

function start() {
  generation += 1;
  snapshot = EMPTY;
  void load();
  timer = setInterval(() => {
    if (document.visibilityState === "visible") void load();
  }, REFRESH_MS);
  document.addEventListener("visibilitychange", onFocus);
}

function stop() {
  generation += 1;
  if (timer) clearInterval(timer);
  timer = null;
  document.removeEventListener("visibilitychange", onFocus);
  snapshot = EMPTY;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (listeners.size === 1) start();
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) stop();
  };
}

const getSnapshot = () => snapshot;
const getServerSnapshot = () => EMPTY;

/** Put the server's copy of one entry into the list. */
function upsert(entry: FoodFeedback) {
  const exists = snapshot.entries.some((e) => e.id === entry.id);
  emit({
    ...snapshot,
    entries: exists ? snapshot.entries.map((e) => (e.id === entry.id ? entry : e)) : [entry, ...snapshot.entries],
  });
}

async function send(url: string, method: "POST" | "PATCH", body: unknown) {
  try {
    const res = await fetch(url, {
      method,
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const { body: data, message } = await readMessage(res);
    // A refused action still returns the latest copy: show it.
    if (data?.entry) upsert(data.entry as FoodFeedback);
    return res.ok ? { ok: true as const, data } : { ok: false as const, error: message };
  } catch {
    return { ok: false as const, error: "Network error. Please try again." };
  }
}

// ---- actions ----
/** A Student submits feedback for one of today's meals, or edits it the same day. */
async function submit(input: SubmitInput): Promise<ActionResult<{ entry: FoodFeedback; mode: "created" | "updated" }>> {
  const result = await send("/api/food-feedback", "POST", input);
  if (!result.ok) return result;
  return { ok: true, value: { entry: result.data.entry, mode: result.data.mode } };
}

/** Pending Review to Reviewed. Any warden may do this for any block. */
async function markReviewed(id: string): Promise<ActionResult<FoodFeedback>> {
  const result = await send(`/api/food-feedback/${encodeURIComponent(id)}`, "PATCH", { action: "review" });
  return result.ok ? { ok: true, value: result.data.entry } : result;
}

/** Pending Review or Reviewed to Responded. The response cannot be empty. */
async function respond(id: string, text: string): Promise<ActionResult<FoodFeedback>> {
  const result = await send(`/api/food-feedback/${encodeURIComponent(id)}`, "PATCH", { action: "respond", text });
  return result.ok ? { ok: true, value: result.data.entry } : result;
}

export const feedbackStore = {
  subscribe,
  getSnapshot,
  getServerSnapshot,
  submit,
  markReviewed,
  respond,
  refresh: () => load(),
};
