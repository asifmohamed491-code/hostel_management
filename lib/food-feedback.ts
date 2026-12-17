// Food Feedback - Phase 1 (frontend preview only).
//
// Types, rules, statistics, filters and the sample dataset shared by the Student and Warden pages.
// Nothing here touches a database or an API. Phase 2 can return these same shapes from API routes.
import { MEALS, addDays, formatDate, todayKey, type MealId } from "@/lib/food-menu";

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
  /** True for the built-in sample entries, so the UI can label them. */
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

// ---------------------------------------------------------------------------------------------
// Preview identities
// ---------------------------------------------------------------------------------------------
// Sample students reuse the demo accounts of scripts/seed-demo-hostel.ts, so signing in as one of
// those accounts shows that student's sample history (history is matched by register number).
const SAMPLE_STUDENTS = {
  asif: { key: "812924104001", name: "Mohamed Asif", registerNumber: "812924104001", block: "Block A", room: "A-101" },
  vignesh: { key: "812924104009", name: "Vignesh S", registerNumber: "812924104009", block: "Block B", room: "B-201" },
  priya: { key: "812924104006", name: "Priya Sharma", registerNumber: "812924104006", block: "Block A", room: "A-102" },
  kavya: { key: "812924104010", name: "Kavya M", registerNumber: "812924104010", block: "Block B", room: "B-201" },
  dinesh: { key: "812924104013", name: "Dinesh Kumar", registerNumber: "812924104013", block: "Block B", room: "B-202" },
  keerthana: { key: "812924104015", name: "Keerthana M", registerNumber: "812924104015", block: "Block C", room: "C-301" },
} satisfies Record<string, FeedbackStudent>;

export const WARDEN_A: FeedbackWarden = { key: "preview-warden-a", name: "Warden A", block: "Block A" };
export const WARDEN_B: FeedbackWarden = { key: "preview-warden-b", name: "Warden B", block: "Block B" };

export type PersonaId = "student-a" | "student-b" | "warden-a" | "warden-b";

export interface Persona {
  id: PersonaId;
  role: "student" | "warden";
  label: string;
  detail: string;
  student?: FeedbackStudent;
  warden?: FeedbackWarden;
}

/** Development-only identities. Student A and B are demo accounts; Warden A and B are generic. */
export const PERSONAS: Persona[] = [
  { id: "student-a", role: "student", label: "Student A", detail: "Mohamed Asif, Block A, A-101", student: SAMPLE_STUDENTS.asif },
  { id: "student-b", role: "student", label: "Student B", detail: "Vignesh S, Block B, B-201", student: SAMPLE_STUDENTS.vignesh },
  { id: "warden-a", role: "warden", label: "Warden A", detail: "Block A", warden: WARDEN_A },
  { id: "warden-b", role: "warden", label: "Warden B", detail: "Block B", warden: WARDEN_B },
];

export const isPersonaId = (value: unknown): value is PersonaId => PERSONAS.some((p) => p.id === value);

// ---------------------------------------------------------------------------------------------
// Sample dataset
// ---------------------------------------------------------------------------------------------
interface SeedRow {
  /** Days before today. */
  day: number;
  meal: MealId;
  who: keyof typeof SAMPLE_STUDENTS;
  /** overall, taste, quality, quantity, hygiene. */
  r: [number, number, number, number, number];
  comment?: string;
  status?: "reviewed" | "responded";
  by?: "a" | "b";
  reply?: string;
  edited?: boolean;
}

// Oldest first, so feedback IDs rise with time. Today's rows are all breakfast, so every Student
// still has lunch and dinner to submit. Any warden may act on any block (A answers Block B, etc.).
const SEED_ROWS: SeedRow[] = [
  { day: 5, meal: "breakfast", who: "asif", r: [4, 4, 4, 4, 5], comment: "Idli was soft and the sambar was tasty.", status: "responded", by: "a", reply: "Thank you. We will keep the sambar recipe consistent." },
  { day: 5, meal: "lunch", who: "vignesh", r: [2, 2, 3, 2, 4], comment: "Rice was undercooked and the portion was small.", status: "responded", by: "b", reply: "Sorry about this. We have spoken to the kitchen team about cooking time and portion size." },
  { day: 5, meal: "dinner", who: "priya", r: [5, 5, 5, 4, 5], status: "reviewed", by: "a" },
  { day: 4, meal: "breakfast", who: "kavya", r: [3, 3, 3, 3, 4], comment: "Okay overall, but the chutney was too watery.", status: "reviewed", by: "b" },
  { day: 4, meal: "lunch", who: "dinesh", r: [1, 1, 2, 2, 2], comment: "Food was cold and the curry was very salty.", status: "responded", by: "a", reply: "Thank you for flagging this. We have asked the kitchen to serve food hotter and to use less salt." },
  { day: 4, meal: "dinner", who: "keerthana", r: [4, 4, 4, 5, 4], comment: "Chapati was fresh and soft." },
  { day: 3, meal: "breakfast", who: "asif", r: [3, 3, 4, 3, 4], comment: "Same menu as last week.", status: "reviewed", by: "a" },
  { day: 3, meal: "lunch", who: "priya", r: [4, 4, 4, 4, 4] },
  { day: 3, meal: "dinner", who: "vignesh", r: [2, 2, 2, 3, 3], comment: "Everything was too oily." },
  { day: 2, meal: "breakfast", who: "kavya", r: [5, 5, 5, 5, 5], comment: "Excellent pongal today.", status: "responded", by: "b", reply: "Glad you enjoyed it. We will pass this on to the cooks." },
  { day: 2, meal: "lunch", who: "keerthana", r: [3, 3, 3, 4, 3], comment: "Average meal." },
  { day: 2, meal: "dinner", who: "asif", r: [4, 5, 4, 4, 4], comment: "Dosa was crisp and hot." },
  { day: 2, meal: "dinner", who: "dinesh", r: [2, 2, 3, 2, 3], comment: "The quantity was not enough and it ran out early." },
  { day: 1, meal: "breakfast", who: "asif", r: [3, 3, 3, 3, 4], comment: "Idli was a little hard." },
  { day: 1, meal: "breakfast", who: "vignesh", r: [4, 4, 4, 4, 4], comment: "A good start to the day.", status: "reviewed", by: "b" },
  { day: 1, meal: "lunch", who: "asif", r: [5, 5, 5, 5, 5], comment: "Best lunch of the week.", status: "responded", by: "a", reply: "Thank you for the kind words." },
  { day: 1, meal: "lunch", who: "priya", r: [3, 3, 2, 3, 4], comment: "Vegetables were overcooked." },
  { day: 1, meal: "dinner", who: "asif", r: [4, 4, 5, 4, 4], comment: "Chapati and paneer were nice.", status: "reviewed", by: "a" },
  { day: 1, meal: "dinner", who: "kavya", r: [4, 4, 4, 4, 5] },
  { day: 1, meal: "dinner", who: "keerthana", r: [1, 1, 1, 2, 1], comment: "Found a hair in the rice. Hygiene needs attention." },
  { day: 0, meal: "breakfast", who: "asif", r: [4, 4, 4, 3, 4], comment: "Upma was good but the portion was a little small.", edited: true },
  { day: 0, meal: "breakfast", who: "vignesh", r: [3, 3, 3, 4, 4], comment: "Coffee was lukewarm.", status: "responded", by: "a", reply: "Thanks for letting us know. We will check the flask temperature." },
  { day: 0, meal: "breakfast", who: "kavya", r: [5, 5, 4, 5, 5] },
  { day: 0, meal: "breakfast", who: "dinesh", r: [2, 2, 2, 3, 3], comment: "Dosa was dry.", status: "reviewed", by: "b" },
];

const MINUTE = 60_000;

/** The sample dataset, with dates relative to today so edit and read-only states always exist. */
export function buildSeed(now: Date = new Date()): { entries: FoodFeedback[]; nextId: number } {
  const today = todayKey();
  const clamp = (ms: number) => new Date(Math.min(ms, now.getTime())).toISOString();
  let todayIndex = 0;

  const entries = SEED_ROWS.map((row, index): FoodFeedback => {
    const date = addDays(today, -row.day);
    const { start, end } = mealMeta(row.meal);
    const isToday = row.day === 0;

    // Today's rows are stamped just before "now"; earlier rows shortly after their meal ended.
    const created = isToday
      ? now.getTime() - (150 - 20 * todayIndex++) * MINUTE
      : new Date(`${date}T${end}:00+05:30`).getTime() + (20 + (index % 4) * 7) * MINUTE;
    const reviewedMs = created + (isToday ? 25 : 90) * MINUTE;
    const respondedMs = created + (isToday ? 40 : 240) * MINUTE;

    const warden = row.by === "b" ? WARDEN_B : WARDEN_A;
    const [overall, taste, quality, quantity, hygiene] = row.r;
    const status = row.status ?? "pending_review";

    return {
      id: formatFeedbackId(index + 1),
      student: { ...SAMPLE_STUDENTS[row.who] },
      meal: row.meal,
      date,
      mealStart: start,
      mealEnd: end,
      menuItems: [],
      ratings: { overall, taste, quality, quantity, hygiene },
      comment: row.comment ?? "",
      status,
      createdAt: clamp(created),
      updatedAt: clamp(row.edited ? created + 10 * MINUTE : created),
      reviewedAt: status === "reviewed" ? clamp(reviewedMs) : null,
      reviewedBy: status === "reviewed" ? warden : null,
      response:
        status === "responded" && row.reply ? { text: row.reply, at: clamp(respondedMs), by: warden } : null,
      sample: true,
    };
  });

  return { entries, nextId: entries.length + 1 };
}
