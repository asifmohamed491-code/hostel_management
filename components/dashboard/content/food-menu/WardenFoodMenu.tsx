"use client";

import { useCallback, useState } from "react";
import { Coffee, Moon, Plus, Trash2, UtensilsCrossed, CalendarDays } from "lucide-react";

import { FoodItemModal } from "@/components/dashboard/content/food-menu/FoodItemModal";
import {
  DateNav,
  DayMenu,
  GLASS,
  MenuError,
  MenuSkeleton,
  PRIMARY,
  PageHeader,
  WeekMenu,
} from "@/components/dashboard/content/food-menu/MenuParts";
import { RoomModal as Modal } from "@/components/dashboard/content/super-admin/rooms/RoomModal";
import {
  WardenReportToast as Toast,
  type ToastMessage,
} from "@/components/dashboard/content/super-admin/warden-report/WardenReportToast";
import { DashboardReveal, DashboardSwap } from "@/components/dashboard/motion/DashboardMotion";
import { useFoodMenu } from "@/hooks/useFoodMenu";
import {
  formatDate,
  itemsFor,
  todayKey,
  weekOf,
  type FoodItem,
  type MealId,
  type MenuScope,
} from "@/lib/food-menu";

type Dialog = { type: "form"; item?: FoodItem; meal: MealId } | { type: "delete"; item: FoodItem } | null;

export function WardenFoodMenu() {
  const [selected, setSelected] = useState<string | null>(null);
  const today = todayKey();
  const date = selected ?? today;
  const week = weekOf(date);
  const { data, ready, error, reload, saveItem, deleteItem, restoreWeekly } = useFoodMenu(week[0]!, week[6]!);
  const [scope, setScope] = useState<MenuScope>("weekly");
  const [deleting, setDeleting] = useState(false);
  const [view, setView] = useState<"daily" | "weekly">("daily");
  const [dialog, setDialog] = useState<Dialog>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const close = useCallback(() => setDialog(null), []);
  const dismiss = useCallback(() => setToast(null), []);

  if (!data) return error ? <div className="pt-4"><MenuError message={error} onRetry={reload} /></div> : <MenuSkeleton />;

  const { items, overrides } = data;
  const isSpecial = (item: FoodItem) => overrides.some((o) => o.date === item.date && o.meal === item.meal);
  const count = (meal: MealId) => itemsFor(items, today, meal).length;
  const planned = (["breakfast", "lunch", "dinner"] as const).filter((meal) => count(meal) > 0).length;
  const notify = (type: "success" | "error", message: string) => setToast({ id: Date.now(), type, message });
  const done = (message: string) => {
    setDialog(null);
    notify("success", message);
  };

  async function confirmDelete(item: FoodItem) {
    setDeleting(true);
    const failure = await deleteItem(item, isSpecial(item) ? "date" : scope);
    setDeleting(false);
    if (!failure) return done(`${item.name} deleted.`);
    setDialog(null);
    notify("error", failure.message);
  }

  const cards = [
    { label: "Today's Meals", value: `${planned} of 3`, caption: "meals planned", Icon: CalendarDays },
    { label: "Breakfast", value: count("breakfast"), caption: "items today", Icon: Coffee },
    { label: "Lunch", value: count("lunch"), caption: "items today", Icon: UtensilsCrossed },
    { label: "Dinner", value: count("dinner"), caption: "items today", Icon: Moon },
  ];

  return (
    <DashboardReveal className="flex w-full flex-col gap-4 pt-4 xl:pt-5">
      <PageHeader home="/dashboard/warden" subtitle="Manage daily hostel meals and food schedules." date={date}>
        <button type="button" className={PRIMARY} onClick={() => setDialog({ type: "form", meal: "breakfast" })}>
          <Plus className="h-4 w-4" />
          Add Food Item
        </button>
      </PageHeader>

      <div data-reveal-group className="grid grid-cols-2 gap-3.5 xl:grid-cols-4">
        {cards.map(({ label, value, caption, Icon }) => (
          <div key={label} className="sa-dashboard-card sa-dashboard-card--stat rounded-[22px] border border-white/60 bg-white/70 p-4 backdrop-blur-[20px]">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-heading/45">{label}</p>
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <Icon className="h-4 w-4" />
              </span>
            </div>
            <p data-count className="mt-2 text-2xl font-bold text-heading">{value}</p>
            <p className="text-[12px] font-medium text-heading/50">{caption}</p>
          </div>
        ))}
      </div>

      <p className="text-[12.5px] font-medium text-heading/55">
        One menu for the whole hostel. The weekly menu repeats every week; special menus apply to one date only.
      </p>
      {error && <MenuError message={error} onRetry={reload} />}

      <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
        <DateNav date={date} step={view === "weekly" ? 7 : 1} onChange={setSelected} />
        <div className="flex gap-2">
          {(["daily", "weekly"] as const).map((mode) => (
            <button key={mode} type="button" aria-pressed={view === mode} onClick={() => setView(mode)} className={view === mode ? PRIMARY : GLASS}>
              {mode === "daily" ? "Daily Menu" : "Weekly Menu"}
            </button>
          ))}
        </div>
      </div>

      <DashboardSwap id={`${view}:${view === "weekly" ? week[0] : date}`} ready={ready}>
      {!ready ? (
        <MenuSkeleton />
      ) : view === "daily" ? (
        <DayMenu
          overrides={overrides}
          items={items}
          date={date}
          manage={{
            onAdd: (meal) => setDialog({ type: "form", meal }),
            onEdit: (item) => setDialog({ type: "form", item, meal: item.meal }),
            onDelete: (item) => {
              setScope("weekly");
              setDialog({ type: "delete", item });
            },
            onRestore: async (meal) => {
              const failure = await restoreWeekly(date, meal);
              notify(failure ? "error" : "success", failure?.message ?? "Weekly menu restored.");
            },
          }}
        />
      ) : (
        <WeekMenu
          overrides={overrides}
          items={items}
          date={date}
          onSelect={(day) => {
            setSelected(day);
            setView("daily");
          }}
        />
      )}
      </DashboardSwap>

      {dialog?.type === "form" && (
        <FoodItemModal
          items={items}
          overrides={overrides}
          item={dialog.item}
          date={date}
          meal={dialog.meal}
          onClose={close}
          onSave={async (input) => {
            const failure = await saveItem(input, dialog.item);
            if (!failure) {
              setSelected(input.date);
              setView("daily");
              done(`${input.name} ${dialog.item ? "updated" : "added"}.`);
              return null;
            }
            // Someone else changed it: close so the latest version can be reopened.
            if (dialog.item && failure.status === 409) {
              setDialog(null);
              notify("error", failure.message);
            }
            return failure.message;
          }}
        />
      )}
      {dialog?.type === "delete" && (
        <Modal title="Delete food item?" description={dialog.item.name} icon={<Trash2 className="h-[18px] w-[18px]" />} onClose={close}>
          <label className="flex flex-col gap-1 text-[12px] font-semibold text-heading/90">
            Remove from
            <select
              value={isSpecial(dialog.item) ? "date" : scope}
              onChange={(e) => setScope(e.target.value as MenuScope)}
              className="rounded-xl border border-white/60 bg-white/60 px-3 py-2.5 text-[12.5px] font-medium text-heading"
            >
              {!isSpecial(dialog.item) && (
                <option value="weekly">Every {formatDate(dialog.item.date, { weekday: "long" })} (weekly menu)</option>
              )}
              <option value="date">Only {formatDate(dialog.item.date, { day: "numeric", month: "long", year: "numeric" })}</option>
            </select>
          </label>
          <div className="mt-4 flex gap-2.5">
            <button type="button" data-autofocus onClick={close} className={`${GLASS} flex-1`}>
              Cancel
            </button>
            <button
              type="button"
              className="flex-1 rounded-xl bg-red-600 px-4 py-2.5 text-[13px] font-semibold text-white hover:bg-red-700"
              disabled={deleting}
              onClick={() => void confirmDelete(dialog.item)}
            >
              {deleting ? "Deleting..." : "Delete"}
            </button>
          </div>
        </Modal>
      )}
      <Toast toast={toast} onDismiss={dismiss} />
    </DashboardReveal>
  );
}
