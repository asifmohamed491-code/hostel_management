"use client";

// Pieces shared by the Warden and Student Food Menu pages.
// "Special" marks a date-specific menu replacing the weekly one.
import Link from "next/link";
import { ChevronLeft, ChevronRight, Coffee, Moon, Pencil, Trash2, UtensilsCrossed } from "lucide-react";

import { DashboardCard } from "@/components/dashboard/content/DashboardCard";
import { cn } from "@/lib/cn";
import {
  MEALS,
  addDays,
  formatDate,
  formatTime,
  itemsFor,
  todayKey,
  weekOf,
  type FoodItem,
  type MealId,
  type MealOverride,
} from "@/lib/food-menu";

const ICONS = { breakfast: Coffee, lunch: UtensilsCrossed, dinner: Moon } as const;

export const GLASS =
  "sa-student-action-btn inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200/80 bg-white/80 px-3 py-2 " +
  "text-[12.5px] font-semibold text-heading/70 hover:border-primary/40 hover:text-heading focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50";

export const PRIMARY =
  "inline-flex items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-[13px] font-semibold text-white " +
  "shadow-md shadow-primary/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50";

export function PageHeader({
  home,
  subtitle,
  date,
  children,
}: {
  home: string;
  subtitle: string;
  date: string;
  children?: React.ReactNode;
}) {
  return (
    <>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-[22px] font-semibold text-heading xl:text-[28px]">Food Menu</h1>
          <p className="mt-1 text-[13px] font-medium text-heading/55">{subtitle}</p>
          <nav aria-label="Breadcrumb" className="mt-1.5 flex items-center gap-1.5 text-[12.5px] font-medium text-heading/45">
            <Link href={home} className="hover:text-primary">
              Dashboard
            </Link>
            <ChevronRight className="h-3.5 w-3.5" aria-hidden />
            <span aria-current="page" className="text-heading/70">
              Food Menu
            </span>
          </nav>
          <p className="mt-2 text-[14px] font-semibold text-primary">
            {formatDate(date, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
          </p>
        </div>
        {children}
      </div>
    </>
  );
}

export function DateNav({ date, step, onChange }: { date: string; step: 1 | 7; onChange: (date: string) => void }) {
  const unit = step === 7 ? "week" : "day";
  return (
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" className={GLASS} onClick={() => onChange(addDays(date, -step))} aria-label={`Previous ${unit}`}>
        <ChevronLeft className="h-3.5 w-3.5" />
        Previous {unit}
      </button>
      <input
        type="date"
        value={date}
        aria-label="Select date"
        onChange={(e) => e.target.value && onChange(e.target.value)}
        className={GLASS}
      />
      <button type="button" className={GLASS} onClick={() => onChange(todayKey())}>
        Today
      </button>
      <button type="button" className={GLASS} onClick={() => onChange(addDays(date, step))} aria-label={`Next ${unit}`}>
        Next {unit}
        <ChevronRight className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}

interface Manage {
  onAdd: (meal: MealId) => void;
  onEdit: (item: FoodItem) => void;
  onDelete: (item: FoodItem) => void;
  onRestore: (meal: MealId) => void;
}

/** Breakfast, lunch and dinner for one date. Read-only unless `manage` is given. */
export function DayMenu({
  items,
  overrides,
  date,
  manage,
}: {
  items: FoodItem[];
  overrides: MealOverride[];
  date: string;
  manage?: Manage;
}) {
  if (!manage && itemsFor(items, date).length === 0) {
    return (
      <DashboardCard className="sa-dashboard-card sa-dashboard-card--pearl" bodyClassName="px-4 py-12 text-center">
        <UtensilsCrossed className="mx-auto h-7 w-7 text-primary" aria-hidden />
        <p className="mt-3 text-[15px] font-semibold text-heading">No food menu available for this date.</p>
      </DashboardCard>
    );
  }

  return (
    <div data-reveal-group className="grid grid-cols-1 items-start gap-4 lg:grid-cols-3">
      {MEALS.map(({ id, label }) => {
        const meal = itemsFor(items, date, id);
        const Icon = ICONS[id];
        const special = overrides.find((o) => o.date === date && o.meal === id);
        const timing = meal[0] ?? special;
        return (
          <DashboardCard
            key={id}
            title={label}
            subtitle={timing ? `${formatTime(timing.startTime)} - ${formatTime(timing.endTime)}` : "Not scheduled"}
            icon={<Icon className="h-[18px] w-[18px]" />}
            className="sa-dashboard-card sa-dashboard-card--pearl"
            bodyClassName="flex flex-col gap-2 px-[15px] py-4"
          >
            {special && <span className="self-start rounded-full bg-primary/10 px-2.5 py-1 text-[11px] font-semibold text-primary">Special menu for this date</span>}
            {meal.length === 0 && (
              <p className="py-3 text-center text-[12.5px] font-medium text-heading/45">
                {special ? "Not served on this date." : "No items added."}
              </p>
            )}
            <ul data-rows className="flex flex-col gap-2">
              {meal.map((item) => (
                <li key={item.id} className="flex items-start gap-2 rounded-xl border border-slate-200/80 bg-white/80 px-3 py-2">
                  <div className="min-w-0 flex-1 break-words">
                    <p className="text-[13.5px] font-semibold text-heading">{item.name}</p>
                    {item.description && <p className="text-[12px] font-medium text-heading/55">{item.description}</p>}
                  </div>
                  {manage && (
                    <>
                      <button type="button" className="p-1 text-heading/55 hover:text-primary" aria-label={`Edit ${item.name}`} onClick={() => manage.onEdit(item)}>
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button type="button" className="p-1 text-heading/55 hover:text-red-600" aria-label={`Delete ${item.name}`} onClick={() => manage.onDelete(item)}>
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </>
                  )}
                </li>
              ))}
            </ul>
            {manage && (
              <button type="button" className={GLASS} onClick={() => manage.onAdd(id)}>
                Add to {label}
              </button>
            )}
            {manage && special && (
              <button type="button" className={GLASS} onClick={() => manage.onRestore(id)}>
                Restore weekly menu
              </button>
            )}
          </DashboardCard>
        );
      })}
    </div>
  );
}

export function WeekMenu({
  items,
  overrides,
  date,
  onSelect,
}: {
  items: FoodItem[];
  overrides: MealOverride[];
  date: string;
  onSelect: (date: string) => void;
}) {
  return (
    <div data-rows className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {weekOf(date).map((day) => (
        <button
          key={day}
          type="button"
          onClick={() => onSelect(day)}
          aria-pressed={day === date}
          className={cn(
            "sa-student-action-btn flex flex-col items-stretch justify-start gap-2 rounded-2xl border bg-white/80 p-3.5 text-left hover:border-primary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50",
            day === date ? "border-primary ring-2 ring-primary/30" : "border-slate-200/80"
          )}
        >
          <span className="flex items-center justify-between gap-2 text-[13px] font-semibold text-heading">
            {formatDate(day, { weekday: "long", day: "numeric", month: "short" })}
            {day === todayKey() && <span className="rounded-full bg-primary px-2 py-0.5 text-[10.5px] text-white">Today</span>}
          </span>
          {MEALS.map(({ id, label }) => (
            <span key={id} className="block text-[12px]">
              <span className="block font-semibold text-primary">
                {label}
                {overrides.some((o) => o.date === day && o.meal === id) && " (Special)"}
              </span>
              <span className="block break-words font-medium text-heading/65">
                {itemsFor(items, day, id).map((item) => item.name).join(", ") || "Not available"}
              </span>
            </span>
          ))}
        </button>
      ))}
    </div>
  );
}

export function MenuError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300/70 bg-amber-50/90 px-3.5 py-2.5 text-[12.5px] font-semibold text-amber-800">
      {message}
      <button type="button" className={GLASS} onClick={onRetry}>
        Try again
      </button>
    </div>
  );
}

export const MenuSkeleton = () => (
  <div aria-busy="true" aria-label="Loading food menu" className="mt-4 h-[360px] animate-pulse rounded-[22px] bg-white/50" />
);
