"use client";

import { useCallback, useState } from "react";
import { Coffee, Moon, Plus, Trash2, UtensilsCrossed, CalendarDays } from "lucide-react";

import { FoodItemModal } from "@/components/dashboard/content/food-menu/FoodItemModal";
import {
  DateNav,
  DayMenu,
  GLASS,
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
import { useFoodMenu } from "@/hooks/useFoodMenu";
import { itemsFor, todayKey, type FoodItem, type MealId } from "@/lib/food-menu";

type Dialog = { type: "form"; item?: FoodItem; meal: MealId } | { type: "delete"; item: FoodItem } | null;

export function WardenFoodMenu() {
  const { items, saveItem, deleteItem } = useFoodMenu();
  const [selected, setSelected] = useState<string | null>(null);
  const [view, setView] = useState<"daily" | "weekly">("daily");
  const [dialog, setDialog] = useState<Dialog>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const close = useCallback(() => setDialog(null), []);
  const dismiss = useCallback(() => setToast(null), []);

  if (!items) return <MenuSkeleton />;

  const date = selected ?? todayKey();
  const today = todayKey();
  const count = (meal: MealId) => itemsFor(items, today, meal).length;
  const planned = (["breakfast", "lunch", "dinner"] as const).filter((meal) => count(meal) > 0).length;
  const done = (message: string) => {
    setDialog(null);
    setToast({ id: Date.now(), type: "success", message });
  };

  const cards = [
    { label: "Today's Meals", value: `${planned} of 3`, caption: "meals planned", Icon: CalendarDays },
    { label: "Breakfast", value: count("breakfast"), caption: "items today", Icon: Coffee },
    { label: "Lunch", value: count("lunch"), caption: "items today", Icon: UtensilsCrossed },
    { label: "Dinner", value: count("dinner"), caption: "items today", Icon: Moon },
  ];

  return (
    <div className="flex w-full flex-col gap-4 pt-4 xl:pt-5">
      <PageHeader home="/dashboard/warden" subtitle="Manage daily hostel meals and food schedules." date={date}>
        <button type="button" className={PRIMARY} onClick={() => setDialog({ type: "form", meal: "breakfast" })}>
          <Plus className="h-4 w-4" />
          Add Food Item
        </button>
      </PageHeader>

      <div className="grid grid-cols-2 gap-3.5 xl:grid-cols-4">
        {cards.map(({ label, value, caption, Icon }) => (
          <div key={label} className="sa-dashboard-card sa-dashboard-card--stat rounded-[22px] border border-white/60 bg-white/70 p-4 backdrop-blur-[20px]">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-heading/45">{label}</p>
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <Icon className="h-4 w-4" />
              </span>
            </div>
            <p className="mt-2 text-2xl font-bold text-heading">{value}</p>
            <p className="text-[12px] font-medium text-heading/50">{caption}</p>
          </div>
        ))}
      </div>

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

      {view === "daily" ? (
        <DayMenu
          items={items}
          date={date}
          manage={{
            onAdd: (meal) => setDialog({ type: "form", meal }),
            onEdit: (item) => setDialog({ type: "form", item, meal: item.meal }),
            onDelete: (item) => setDialog({ type: "delete", item }),
          }}
        />
      ) : (
        <WeekMenu
          items={items}
          date={date}
          onSelect={(day) => {
            setSelected(day);
            setView("daily");
          }}
        />
      )}

      {dialog?.type === "form" && (
        <FoodItemModal
          items={items}
          item={dialog.item}
          date={date}
          meal={dialog.meal}
          onClose={close}
          onSave={(item) => {
            saveItem(item);
            setSelected(item.date);
            setView("daily");
            done(`${item.name} ${dialog.item ? "updated" : "added"}.`);
          }}
        />
      )}
      {dialog?.type === "delete" && (
        <Modal title="Delete food item?" description={dialog.item.name} icon={<Trash2 className="h-[18px] w-[18px]" />} onClose={close}>
          <p className="text-[13px] font-medium text-heading/70">This removes the item from this meal.</p>
          <div className="mt-4 flex gap-2.5">
            <button type="button" data-autofocus onClick={close} className={`${GLASS} flex-1`}>
              Cancel
            </button>
            <button
              type="button"
              className="flex-1 rounded-xl bg-red-600 px-4 py-2.5 text-[13px] font-semibold text-white hover:bg-red-700"
              onClick={() => {
                deleteItem(dialog.item.id);
                done(`${dialog.item.name} deleted.`);
              }}
            >
              Delete
            </button>
          </div>
        </Modal>
      )}
      <Toast toast={toast} onDismiss={dismiss} />
    </div>
  );
}
