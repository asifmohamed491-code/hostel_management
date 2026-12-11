"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { UtensilsCrossed } from "lucide-react";
import { z } from "zod";

import { GLASS, PRIMARY } from "@/components/dashboard/content/food-menu/MenuParts";
import { RoomModal as Modal } from "@/components/dashboard/content/super-admin/rooms/RoomModal";
import { MEALS, itemsFor, type FoodItem, type MealId } from "@/lib/food-menu";

const schema = z
  .object({
    name: z.string().trim().min(2, "Enter the food item name").max(60, "Name is too long"),
    meal: z.enum(["breakfast", "lunch", "dinner"]),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Select a date"),
    startTime: z.string().min(1, "Select a start time"),
    endTime: z.string().min(1, "Select an end time"),
    description: z.string().trim().max(160, "Keep it under 160 characters"),
  })
  .refine((v) => !v.startTime || !v.endTime || v.endTime > v.startTime, {
    path: ["endTime"],
    message: "End time must be after the start time",
  });

type Values = z.infer<typeof schema>;

interface Props {
  items: FoodItem[];
  item?: FoodItem;
  date: string;
  meal: MealId;
  onClose: () => void;
  onSave: (item: FoodItem) => void;
}

const INPUT =
  "w-full rounded-xl border border-white/60 bg-white/60 px-3 py-2.5 text-[12.5px] font-medium text-heading focus:outline-none focus:ring-2 focus:ring-primary/30";

export function FoodItemModal({ items, item, date, meal, onClose, onSave }: Props) {
  // Timing already set for that meal, else the usual one.
  const timing = (day: string, id: MealId) => {
    const existing = itemsFor(items, day, id)[0];
    const usual = MEALS.find((m) => m.id === id)!;
    return { startTime: existing?.startTime ?? usual.start, endTime: existing?.endTime ?? usual.end };
  };

  const {
    register,
    handleSubmit,
    getValues,
    setValue,
    formState: { errors },
  } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: item ?? { name: "", meal, date, description: "", ...timing(date, meal) },
  });

  function applyTiming() {
    const { date: day, meal: id } = getValues();
    const next = timing(day, id);
    setValue("startTime", next.startTime);
    setValue("endTime", next.endTime);
  }

  const field = (name: keyof Values, label: string, control: React.ReactNode) => (
    <label className="flex flex-col gap-1 text-[12px] font-semibold text-heading/90">
      {label}
      {control}
      {errors[name] && <span role="alert" className="text-[11px] font-medium text-red-500">{errors[name]?.message}</span>}
    </label>
  );

  return (
    <Modal
      title={item ? "Edit Food Item" : "Add Food Item"}
      description="The meal time applies to the whole meal on that date."
      icon={<UtensilsCrossed className="h-[18px] w-[18px]" />}
      onClose={onClose}
    >
      <form
        noValidate
        onSubmit={handleSubmit((values) => onSave({ ...values, id: item?.id ?? `item-${Date.now()}` }))}
        className="flex flex-col gap-3"
      >
        {field("name", "Food Item Name", <input className={INPUT} placeholder="e.g. Idli" {...register("name")} />)}
        <div className="grid grid-cols-2 gap-3">
          {field(
            "meal",
            "Meal Category",
            <select className={INPUT} {...register("meal", { onChange: applyTiming })}>
              {MEALS.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
          )}
          {field("date", "Date", <input type="date" className={INPUT} {...register("date", { onChange: applyTiming })} />)}
          {field("startTime", "Meal Time From", <input type="time" className={INPUT} {...register("startTime")} />)}
          {field("endTime", "Meal Time To", <input type="time" className={INPUT} {...register("endTime")} />)}
        </div>
        {field("description", "Description (optional)", <textarea rows={2} className={INPUT} {...register("description")} />)}
        <div className="flex gap-2.5">
          <button type="button" onClick={onClose} className={`${GLASS} flex-1`}>
            Cancel
          </button>
          <button type="submit" className={`${PRIMARY} flex-1`}>
            Save
          </button>
        </div>
      </form>
    </Modal>
  );
}
