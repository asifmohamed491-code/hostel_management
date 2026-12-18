"use client";

import type { ComponentType, SVGProps } from "react";
import { BedDouble, CircleCheck, CircleMinus, Flag, Gauge, Users } from "lucide-react";
import { useWardenAttendanceStats, type StatCardData } from "@/hooks/useWardenAttendanceStats";

const ICONS: Record<string, ComponentType<SVGProps<SVGSVGElement>>> = {
  "total-students": Users,
  "total-rooms": BedDouble,
  "present-today": CircleCheck,
  "absent-today": CircleMinus,
  "active-complaints": Flag,
  "room-occupancy": Gauge,
};

export function StatCardsRow() {
  const { statCards } = useWardenAttendanceStats();

  return (
    <div
      data-reveal-group
      className="grid grid-cols-2 gap-3 sm:gap-3.5 sm:grid-cols-3 xl:flex xl:gap-4.5"
    >
      {statCards.map((card: StatCardData) => {
        const Icon = ICONS[card.id] ?? Gauge;

        return (
          <div
            key={card.id}
            className={
              "group relative flex flex-1 flex-col justify-between overflow-hidden rounded-[22px] " +
              "sa-dashboard-card sa-dashboard-card--stat border border-white/60 bg-white/70 p-3.5 sm:p-4 backdrop-blur-[20px] transition-[transform,box-shadow,border-color] duration-300 ease-out xl:p-5 " +
              "hover:-translate-y-1.5 hover:border-white hover:shadow-xl active:scale-[0.98]"
            }
            style={{ boxShadow: "0 4px 14px 0 rgba(120,90,200,0.07)" }}
          >
            <div className="pointer-events-none absolute -right-6 -top-6 h-20 w-20 rounded-full bg-primary/10 blur-xl transition-transform duration-500 group-hover:scale-150 group-hover:bg-primary/15" />

            <div className="relative z-10 flex items-center justify-between gap-2">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-heading/45 xl:text-[11.5px]">
                {card.label}
              </p>
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <Icon className="h-4 w-4" />
              </span>
            </div>

            <div className="relative z-10 mt-3 flex items-baseline gap-1">
              <p data-count className="text-2xl font-bold tracking-tight text-heading xl:text-[28px]">
                {card.value}
              </p>
            </div>
          </div>
        );
      })}
    </div>
  );
}