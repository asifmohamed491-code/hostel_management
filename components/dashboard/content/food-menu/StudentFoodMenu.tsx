"use client";

// Read-only: this file imports no add, edit or delete controls.
import { useState } from "react";

import { DashboardReveal, DashboardSwap } from "@/components/dashboard/motion/DashboardMotion";
import { DateNav, DayMenu, MenuError, MenuSkeleton, PageHeader, WeekMenu } from "@/components/dashboard/content/food-menu/MenuParts";
import { useFoodMenu } from "@/hooks/useFoodMenu";
import { todayKey, weekOf } from "@/lib/food-menu";

export function StudentFoodMenu() {
  const [selected, setSelected] = useState<string | null>(null);
  const date = selected ?? todayKey();
  const week = weekOf(date);
  const { data, ready, error, reload } = useFoodMenu(week[0]!, week[6]!);

  return (
    <DashboardReveal ready={!!data} className="flex w-full flex-col gap-4 pt-4 xl:pt-5">
      <PageHeader home="/dashboard/student" subtitle="Check your daily hostel meals." date={date} />
      <DateNav date={date} step={7} onChange={setSelected} />
      {error && <MenuError message={error} onRetry={reload} />}
      {!data || !ready ? (
        !error && <MenuSkeleton />
      ) : (
        <DashboardSwap id={date} ready={ready} group className="flex flex-col gap-4">
          <h2 className="text-[16px] font-semibold text-heading">{date === todayKey() ? "Today's Menu" : "Menu for the selected date"}</h2>
          <DayMenu items={data.items} overrides={data.overrides} date={date} />
          <h2 className="mt-1 text-[16px] font-semibold text-heading">Weekly Food Schedule</h2>
          <WeekMenu items={data.items} overrides={data.overrides} date={date} onSelect={setSelected} />
        </DashboardSwap>
      )}
    </DashboardReveal>
  );
}
