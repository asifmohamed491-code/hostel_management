"use client";

// Read-only: this file imports no add, edit or delete controls.
import { useState } from "react";

import { DateNav, DayMenu, MenuSkeleton, PageHeader, WeekMenu } from "@/components/dashboard/content/food-menu/MenuParts";
import { useFoodMenu } from "@/hooks/useFoodMenu";
import { todayKey } from "@/lib/food-menu";

export function StudentFoodMenu() {
  const { items } = useFoodMenu();
  const [selected, setSelected] = useState<string | null>(null);

  if (!items) return <MenuSkeleton />;
  const date = selected ?? todayKey();

  return (
    <div className="flex w-full flex-col gap-4 pt-4 xl:pt-5">
      <PageHeader home="/dashboard/student" subtitle="Check your daily hostel meals." date={date} />
      <DateNav date={date} step={7} onChange={setSelected} />
      <h2 className="text-[16px] font-semibold text-heading">{date === todayKey() ? "Today's Menu" : "Menu for the selected date"}</h2>
      <DayMenu items={items} date={date} />
      <h2 className="mt-1 text-[16px] font-semibold text-heading">Weekly Food Schedule</h2>
      <WeekMenu items={items} date={date} onSelect={setSelected} />
    </div>
  );
}
