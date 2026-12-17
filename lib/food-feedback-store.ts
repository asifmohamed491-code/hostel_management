// Food Feedback - the ONE shared frontend preview store (Phase 1).
//
// Both the Student and the Warden page read and change this same store, so a Student's feedback
// appears on every Warden's dashboard and a Warden's response appears in the Student's history.
// It is a plain module-level store read through useSyncExternalStore (see hooks/useFoodFeedback.ts).
//
// LIMITS: this is NOT a database. State lives in this browser tab's memory and is mirrored to
// sessionStorage only so it survives a reload or a logout and login in the same tab. It is not shared
// with other tabs, browsers or devices, and it is cleared when the tab closes. Phase 2 replaces this
// file with API calls; the action names and rules below are what the API has to enforce.
import {
  COMMENT_MAX,
  RESPONSE_MAX,
  buildSeed,
  formatFeedbackId,
  validateRatings,
  type FeedbackStudent,
  type FeedbackWarden,
  type FoodFeedback,
  type Ratings,
} from "@/lib/food-feedback";
import { todayKey, type MealId } from "@/lib/food-menu";

const STORAGE_KEY = "oasys:food-feedback:preview:v1";

export interface StoreSnapshot {
  /** False on the server and during hydration, true once the client store has loaded. */
  ready: boolean;
  entries: readonly FoodFeedback[];
  nextId: number;
}

export type ActionResult<T> = { ok: true; value: T } | { ok: false; error: string };
const fail = (error: string): { ok: false; error: string } => ({ ok: false, error });

export interface SubmitInput {
  student: FeedbackStudent;
  meal: MealId;
  date: string;
  ratings: Ratings;
  comment: string;
  /** Recorded only when the entry is first created. */
  mealStart: string;
  mealEnd: string;
  menuItems: string[];
}

const SERVER_SNAPSHOT: StoreSnapshot = { ready: false, entries: [], nextId: 1 };

let snapshot: StoreSnapshot = SERVER_SNAPSHOT;
let loaded = false;
const listeners = new Set<() => void>();

// ---- persistence (best effort: the store keeps working in memory if storage is unavailable) ----
function isEntry(value: unknown): value is FoodFeedback {
  if (!value || typeof value !== "object") return false;
  const v = value as Partial<FoodFeedback>;
  return (
    typeof v.id === "string" &&
    typeof v.date === "string" &&
    typeof v.meal === "string" &&
    typeof v.status === "string" &&
    typeof v.createdAt === "string" &&
    !!v.student &&
    typeof v.student.key === "string" &&
    !!v.ratings &&
    typeof v.ratings.overall === "number"
  );
}

function readStored(): StoreSnapshot | null {
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { entries?: unknown; nextId?: unknown };
    if (!Array.isArray(parsed.entries) || !parsed.entries.every(isEntry) || typeof parsed.nextId !== "number") return null;
    return { ready: true, entries: parsed.entries, nextId: parsed.nextId };
  } catch {
    return null;
  }
}

function persist() {
  try {
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ entries: snapshot.entries, nextId: snapshot.nextId }));
  } catch {
    // Private mode or quota: keep going with in-memory state only.
  }
}

function load() {
  if (loaded || typeof window === "undefined") return;
  loaded = true;
  snapshot = readStored() ?? { ready: true, ...buildSeed() };
  persist();
}

function commit(entries: readonly FoodFeedback[], nextId: number) {
  snapshot = { ready: true, entries, nextId };
  persist();
  listeners.forEach((listener) => listener());
}

const replace = (id: string, next: FoodFeedback) => snapshot.entries.map((e) => (e.id === id ? next : e));

// ---- subscription API for useSyncExternalStore ----
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
const getSnapshot = () => {
  load();
  return snapshot;
};
const getServerSnapshot = () => SERVER_SNAPSHOT;

// ---- actions ----
/**
 * A Student submits feedback, or edits their own feedback for the same meal and date. There is one
 * entry per student, meal and date, so a repeated submission can never create a duplicate.
 */
function submit(input: SubmitInput): ActionResult<{ entry: FoodFeedback; mode: "created" | "updated" }> {
  load();
  if (Object.keys(validateRatings(input.ratings)).length > 0) return fail("Please complete all ratings before submitting.");
  const comment = input.comment.trim();
  if (comment.length > COMMENT_MAX) return fail(`Keep the comment under ${COMMENT_MAX} characters.`);

  const now = new Date().toISOString();
  const existing = snapshot.entries.find(
    (e) => e.student.key === input.student.key && e.meal === input.meal && e.date === input.date
  );

  if (existing) {
    if (existing.date !== todayKey()) return fail("Feedback from a previous date is read-only.");
    // Status, review and response are untouched: only the Student's own content changes.
    const entry: FoodFeedback = { ...existing, ratings: { ...input.ratings }, comment, updatedAt: now };
    commit(replace(existing.id, entry), snapshot.nextId);
    return { ok: true, value: { entry, mode: "updated" } };
  }

  if (input.date !== todayKey()) return fail("Feedback can only be submitted for today's meals.");
  const entry: FoodFeedback = {
    id: formatFeedbackId(snapshot.nextId),
    student: { ...input.student },
    meal: input.meal,
    date: input.date,
    mealStart: input.mealStart,
    mealEnd: input.mealEnd,
    menuItems: [...input.menuItems],
    ratings: { ...input.ratings },
    comment,
    status: "pending_review",
    createdAt: now,
    updatedAt: now,
    reviewedAt: null,
    reviewedBy: null,
    response: null,
    sample: false,
  };
  commit([...snapshot.entries, entry], snapshot.nextId + 1);
  return { ok: true, value: { entry, mode: "created" } };
}

/** Pending Review to Reviewed. Any warden may do this for any block. */
function markReviewed(id: string, warden: FeedbackWarden): ActionResult<FoodFeedback> {
  load();
  const existing = snapshot.entries.find((e) => e.id === id);
  if (!existing) return fail("This feedback could not be found.");
  if (existing.status === "reviewed") return fail("Another warden has already marked this feedback as reviewed.");
  if (existing.status === "responded") return fail("This feedback has already been responded to.");

  const entry: FoodFeedback = {
    ...existing,
    status: "reviewed",
    reviewedAt: new Date().toISOString(),
    reviewedBy: { ...warden },
  };
  commit(replace(id, entry), snapshot.nextId);
  return { ok: true, value: entry };
}

/** Pending Review or Reviewed to Responded. The response cannot be empty. */
function respond(id: string, text: string, warden: FeedbackWarden): ActionResult<FoodFeedback> {
  load();
  const reply = text.trim();
  if (!reply) return fail("Enter a response before submitting.");
  if (reply.length > RESPONSE_MAX) return fail(`Keep the response under ${RESPONSE_MAX} characters.`);

  const existing = snapshot.entries.find((e) => e.id === id);
  if (!existing) return fail("This feedback could not be found.");
  if (existing.status === "responded") return fail("Another warden has already responded to this feedback.");

  const entry: FoodFeedback = {
    ...existing,
    status: "responded",
    response: { text: reply, at: new Date().toISOString(), by: { ...warden } },
  };
  commit(replace(id, entry), snapshot.nextId);
  return { ok: true, value: entry };
}

/** Discard everything and go back to the sample dataset. */
function reset() {
  loaded = true;
  const seed = buildSeed();
  commit(seed.entries, seed.nextId);
}

export const feedbackStore = { subscribe, getSnapshot, getServerSnapshot, submit, markReviewed, respond, reset };
