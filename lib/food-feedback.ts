// Food Feedback - types, rules, statistics and filters shared by the Student and Warden pages
// and by the API (lib/food-feedback-server.ts returns these same shapes from MongoDB).
import { MEALS, formatDate, todayKey, type MealId } from "@/lib/food-menu";

// ---------------------------------------------------------------------------------------------
// Rules
// ---------------------------------------------------------------------------------------------
export const COMMENT_MAX = 500;
export const RESPONSE_MAX = 1000;
/** An overall rating of this or lower counts as a low rating. */
export const LOW_RATING_MAX = 2;

export const DETAIL_KEYS = ["taste", "quality", "quantity", "hygiene"] as const;
export type DetailKey = (typeof DETAIL_KEYS)[number];
export type RatingKey = "overall" | DetailKey;

export const RATING_LABEL: Record<RatingKey, string> = {
  overall: "Overall Rating",
  taste: "Taste",
  quality: "Food Quality",
  quantity: "Quantity",
  hygiene: "Hygiene",
};

export type FeedbackStatus = "pending_review" | "reviewed" | "responded";
export const STATUSES: FeedbackStatus[] = ["pending_review", "reviewed", "responded"];
export const STATUS_LABEL: Record<FeedbackStatus, string> = {
  pending_review: "Pending Review",
  reviewed: "Reviewed",
  responded: "Responded",
};

// ---------------------------------------------------------------------------------------------
// Data shapes
// ---------------------------------------------------------------------------------------------
export type Ratings = Record<RatingKey, number>;

/** The student a feedback entry belongs to. `key` is the register number (or account id). */
export interface FeedbackStudent {
  key: string;
  name: string;
  registerNumber: string;
  block: string;
  room: string;
}

/** The warden who reviewed or responded. */
export interface FeedbackWarden {
  key: string;
  name: string;
  block: string;
}

export interface WardenResponse {
  text: string;
  at: string;
  by: FeedbackWarden;
}

export interface FoodFeedback {
  /** "FF-0001". */
  id: string;
  student: FeedbackStudent;
  meal: MealId;
  /** The meal's date, YYYY-MM-DD in the hostel's time zone. */
  date: string;
  /** Meal timing and menu as they were when the feedback was first submitted. */
  mealStart: string;
  mealEnd: string;
  menuItems: string[];
  ratings: Ratings;
  comment: string;
  status: FeedbackStatus;
  /** ISO timestamps. */
  createdAt: string;
  updatedAt: string;
  reviewedAt: string | null;
  reviewedBy: FeedbackWarden | null;
  response: WardenResponse | null;
  /** Always false now; kept so older UI pieces keep compiling. */
  sample: boolean;
}

// ---------------------------------------------------------------------------------------------
// Formatting
// ---------------------------------------------------------------------------------------------
const TZ = "Asia/Kolkata";
const upperMeridiem = (text: string) => text.replace(/\b(am|pm)\b/, (m) => m.toUpperCase());

export const formatDateTime = (iso: string) =>
  upperMeridiem(
    new Date(iso).toLocaleString("en-IN", {
      timeZone: TZ,
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
    })
  );

export const formatClock = (iso: string) =>
  upperMeridiem(new Date(iso).toLocaleTimeString("en-IN", { timeZone: TZ, hour: "numeric", minute: "2-digit" }));

export const formatDay = (dateKey: string) => formatDate(dateKey, { day: "numeric", month: "short", year: "numeric" });

export const mealMeta = (id: MealId) => MEALS.find((m) => m.id === id)!;
export const mealLabel = (id: MealId) => mealMeta(id).label;
const mealOrder = (id: MealId) => MEALS.findIndex((m) => m.id === id);

export const formatFeedbackId = (n: number) => `FF-${String(n).padStart(4, "0")}`;

// ---------------------------------------------------------------------------------------------
// Rules that depend on a single entry
// ---------------------------------------------------------------------------------------------
/** Students can edit only on the same day; earlier entries are read-only. */
export const isEditable = (entry: FoodFeedback, today: string = todayKey()) => entry.date === today;

/** What a Student's meal card shows. */
export type CardStatus = "not_submitted" | "submitted" | "responded";
export const cardStatusOf = (entry: FoodFeedback | undefined): CardStatus =>
  !entry ? "not_submitted" : entry.status === "responded" ? "responded" : "submitted";

/** The student changed their feedback after the warden last acted on it. */
export function editedAfterWarden(entry: FoodFeedback): boolean {
  const last = entry.response?.at ?? entry.reviewedAt;
  return !!last && entry.updatedAt > last;
}

// ---------------------------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------------------------
export type RatingErrors = Partial<Record<RatingKey, string>>;

const isStar = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= 1 && (n as number) <= 5;

export function validateRatings(ratings: Ratings): RatingErrors {
  const errors: RatingErrors = {};
  if (!isStar(ratings.overall)) errors.overall = "Select an overall rating.";
  for (const key of DETAIL_KEYS) {
    if (!isStar(ratings[key])) errors[key] = `Rate the ${RATING_LABEL[key].toLowerCase()}.`;
  }
  return errors;
}

// ---------------------------------------------------------------------------------------------
// Statistics (every number on the Warden page comes from these)
// ---------------------------------------------------------------------------------------------
export interface Summary {
  total: number;
  /** Average overall rating, or null when there is no feedback. */
  average: number | null;
  pending: number;
  reviewed: number;
  responded: number;
  low: number;
}

const mean = (values: number[]) => (values.length ? values.reduce((a, b) => a + b, 0) / values.length : null);

export function summarize(list: readonly FoodFeedback[]): Summary {
  return {
    total: list.length,
    average: mean(list.map((f) => f.ratings.overall)),
    pending: list.filter((f) => f.status === "pending_review").length,
    reviewed: list.filter((f) => f.status === "reviewed").length,
    responded: list.filter((f) => f.status === "responded").length,
    low: list.filter((f) => f.ratings.overall <= LOW_RATING_MAX).length,
  };
}

export interface MealStat {
  meal: MealId;
  label: string;
  average: number | null;
  count: number;
}

export function mealStats(list: readonly FoodFeedback[]): MealStat[] {
  return MEALS.map(({ id, label }) => {
    const ofMeal = list.filter((f) => f.meal === id);
    return { meal: id, label, average: mean(ofMeal.map((f) => f.ratings.overall)), count: ofMeal.length };
  });
}

/** Number of entries per overall star rating, 5 stars first. */
export function distribution(list: readonly FoodFeedback[]) {
  return [5, 4, 3, 2, 1].map((stars) => ({ stars, count: list.filter((f) => f.ratings.overall === stars).length }));
}

export const formatAverage = (value: number | null) => (value === null ? "-" : value.toFixed(1));

// ---------------------------------------------------------------------------------------------
// Filters and ordering
// ---------------------------------------------------------------------------------------------
export interface FeedbackFilters {
  query: string;
  block: string;
  meal: string;
  rating: string;
  status: string;
  from: string;
  to: string;
}

export const NO_FILTERS: FeedbackFilters = {
  query: "",
  block: "all",
  meal: "all",
  rating: "all",
  status: "all",
  from: "",
  to: "",
};

export const hasActiveFilters = (f: FeedbackFilters) => JSON.stringify(f) !== JSON.stringify(NO_FILTERS);

/** Search matches the student name, register number or feedback ID. */
export function applyFilters(list: readonly FoodFeedback[], f: FeedbackFilters): FoodFeedback[] {
  const query = f.query.trim().toLowerCase();
  return list.filter((item) => {
    if (query) {
      const haystack = [item.student.name, item.student.registerNumber, item.id].join(" ").toLowerCase();
      if (!haystack.includes(query)) return false;
    }
    if (f.block !== "all" && item.student.block !== f.block) return false;
    if (f.meal !== "all" && item.meal !== f.meal) return false;
    if (f.rating !== "all" && item.ratings.overall !== Number(f.rating)) return false;
    if (f.status !== "all" && item.status !== f.status) return false;
    if (f.from && item.date < f.from) return false;
    if (f.to && item.date > f.to) return false;
    return true;
  });
}

/** Newest meal date first, then newest submission. */
export function sortFeedback(list: readonly FoodFeedback[]): FoodFeedback[] {
  return [...list].sort(
    (a, b) =>
      b.date.localeCompare(a.date) ||
      mealOrder(b.meal) - mealOrder(a.meal) ||
      b.createdAt.localeCompare(a.createdAt)
  );
}

