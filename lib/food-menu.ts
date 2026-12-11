// Shared Food Menu data shape for the Warden and Student pages. Phase 2 can
// return this same shape from an API.
export const MEALS = [
  { id: "breakfast", label: "Breakfast", start: "07:30", end: "09:00" },
  { id: "lunch", label: "Lunch", start: "12:30", end: "14:00" },
  { id: "dinner", label: "Dinner", start: "19:30", end: "21:00" },
] as const;

export type MealId = (typeof MEALS)[number]["id"];

export interface FoodItem {
  id: string;
  /** Local calendar date, YYYY-MM-DD. */
  date: string;
  meal: MealId;
  name: string;
  /** 24-hour HH:MM. All items of one meal on one date share the timing. */
  startTime: string;
  endTime: string;
  description: string;
}

const pad = (n: number) => String(n).padStart(2, "0");
export const toKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const fromKey = (key: string) => new Date(`${key}T00:00:00`);
export const todayKey = () => toKey(new Date());

export function addDays(key: string, days: number): string {
  const d = fromKey(key);
  d.setDate(d.getDate() + days);
  return toKey(d);
}

/** Monday to Sunday of the week containing the date. */
export function weekOf(key: string): string[] {
  const monday = addDays(key, -((fromKey(key).getDay() + 6) % 7));
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
}

export const formatDate = (key: string, options: Intl.DateTimeFormatOptions) =>
  fromKey(key).toLocaleDateString("en-IN", options);

export function formatTime(value: string): string {
  const [h = 0, m = 0] = value.split(":").map(Number);
  return `${h % 12 || 12}:${pad(m)} ${h < 12 ? "AM" : "PM"}`;
}

export const itemsFor = (items: FoodItem[], date: string, meal?: MealId) =>
  items.filter((item) => item.date === date && (!meal || item.meal === meal));
