"use client";

import { Select } from "@/components/ThemedSelect";
import { useRef, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { UtensilsCrossed } from "lucide-react";
import { z } from "zod";

import { GLASS, PRIMARY } from "@/components/dashboard/content/food-menu/MenuParts";
import { RoomModal as Modal } from "@/components/dashboard/content/super-admin/rooms/RoomModal";
import type { ItemInput } from "@/hooks/useFoodMenu";
import { MEALS, formatDate, itemsFor, type FoodItem, type MealId, type MealOverride } from "@/lib/food-menu";

const schema = z
  .object({
    scope: z.enum(["weekly", "date"]),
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
  overrides: MealOverride[];
  item?: FoodItem;
  date: string;
  meal: MealId;
  onClose: () => void;
  /** Resolves to an error message, or null once saved. */
  onSave: (input: ItemInput) => Promise<string | null>;
}

const INPUT =
  "w-full rounded-xl border border-white/60 bg-white/60 px-3 py-2.5 text-[12.5px] font-medium text-heading focus:outline-none focus:ring-2 focus:ring-primary/30";

export function FoodItemModal({ items, overrides, item, date, meal, onClose, onSave }: Props) {
  const [failure, setFailure] = useState<string | null>(null);
  const hasOverride = (day: string, id: MealId) => overrides.some((o) => o.date === day && o.meal === id);
  // Timing already set for that meal, else the usual one.
  const timing = (day: string, id: MealId) => {
    const existing = itemsFor(items, day, id)[0] ?? overrides.find((o) => o.date === day && o.meal === id);
    const usual = MEALS.find((m) => m.id === id)!;
    return { startTime: existing?.startTime ?? usual.start, endTime: existing?.endTime ?? usual.end };
  };

  const prefill = useRef(item ?? timing(date, meal));
  const {
    watch,
    register,
    handleSubmit,
    getValues,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: item?.name ?? "",
      description: item?.description ?? "",
      meal: item?.meal ?? meal,
      date: item?.date ?? date,
      startTime: item?.startTime ?? timing(date, meal).startTime,
      endTime: item?.endTime ?? timing(date, meal).endTime,
      scope: hasOverride(item?.date ?? date, item?.meal ?? meal) ? "date" : "weekly",
    },
  });

  function applyTiming() {
    const { date: day, meal: id } = getValues();
    const next = timing(day, id);
    prefill.current = next;
    if (hasOverride(day, id)) setValue("scope", "date");
    setValue("startTime", next.startTime);
    setValue("endTime", next.endTime);
  }

  const chosen = watch("date");
  // A special menu can only be changed for its own date.
  const dateOnly = hasOverride(chosen, watch("meal")) || (item !== undefined && hasOverride(item.date, item.meal));

  const submit = handleSubmit(async ({ startTime, endTime, ...values }) => {
    setFailure(
      await onSave({
        ...values,
        scope: dateOnly ? "date" : values.scope,
        ...(startTime !== prefill.current.startTime ? { startTime } : {}),
        ...(endTime !== prefill.current.endTime ? { endTime } : {}),
      })
    );
  });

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
        onSubmit={submit}
        className="flex flex-col gap-3"
      >
        {field("name", "Food Item Name", <input className={INPUT} placeholder="e.g. Idli" {...register("name")} />)}
        <div className="grid grid-cols-2 gap-3">
          {field(
            "meal",
            "Meal Category",
            <Select className={INPUT} {...register("meal", { onChange: applyTiming })}>
              {MEALS.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </Select>
          )}
          {field("date", "Date", <input type="date" className={INPUT} {...register("date", { onChange: applyTiming })} />)}
          {field("startTime", "Meal Time From", <input type="time" className={INPUT} {...register("startTime")} />)}
          {field("endTime", "Meal Time To", <input type="time" className={INPUT} {...register("endTime")} />)}
        </div>
        {field(
          "scope",
          "Applies to",
          <Select className={INPUT} {...register("scope")}>
            {!dateOnly && chosen && <option value="weekly">Every {formatDate(chosen, { weekday: "long" })} (weekly menu)</option>}
            {chosen && <option value="date">Only {formatDate(chosen, { day: "numeric", month: "long", year: "numeric" })}</option>}
          </Select>
        )}
        {field("description", "Description (optional)", <textarea rows={2} className={INPUT} {...register("description")} />)}
        {failure && (
          <p role="alert" className="text-[12px] font-medium text-red-500">
            {failure}
          </p>
        )}
        <div className="flex gap-2.5">
          <button type="button" onClick={onClose} className={`${GLASS} flex-1`}>
            Cancel
          </button>
          <button type="submit" disabled={isSubmitting} className={`${PRIMARY} flex-1 disabled:opacity-60`}>
            {isSubmitting ? "Saving..." : "Save"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
