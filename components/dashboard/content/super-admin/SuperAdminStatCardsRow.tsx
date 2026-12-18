// SuperAdminStatCardsRow.tsx
//
// The Super Admin dashboard's 6-card top row (Total Students / Total
// Wardens / Total Hostel Blocks / Total Rooms / Room Occupancy /
// Active Users). Live MongoDB stats with count-up animation on initial load,
// and silent updates on background polling.
"use client";

import type { ComponentType, SVGProps } from "react";
import { TrendingUp, ShieldCheck, MapPinned, KeyRound, Gauge, Users2 } from "lucide-react";
import { useSuperAdminDashboard } from "@/hooks/useSuperAdminDashboard";
import type { StatCardIcon } from "@/lib/super-admin-dashboard-mock";

const ICONS: Record<StatCardIcon, ComponentType<SVGProps<SVGSVGElement>>> = {
  students: TrendingUp,
  wardens: ShieldCheck,
  blocks: MapPinned,
  rooms: KeyRound,
  occupancy: Gauge,
  activeUsers: Users2,
};

export function SuperAdminStatCardsRow() {
  const { stats } = useSuperAdminDashboard();
  const cards = stats?.statCards ?? [];

  return (
    <div
      data-reveal-group
      className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 xl:grid-cols-6 xl:gap-4"
    >
      {cards.map((card) => {
        const Icon = ICONS[card.icon];
        return (
          <div
            key={card.id}
            className={
              "group relative flex flex-col justify-between overflow-hidden rounded-[22px] " +
              "sa-dashboard-card sa-dashboard-card--stat border border-white/60 bg-white/70 p-4 backdrop-blur-[20px] transition-[transform,box-shadow,border-color] duration-300 ease-out xl:p-5 " +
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

            {card.progressPct !== undefined ? (
              <div className="relative z-10 mt-3 h-2 w-full overflow-hidden rounded-full bg-heading/[0.08]">
                <div
                  data-bar
                  className="h-full rounded-full bg-primary"
                  style={{ width: `${card.progressPct}%` }}
                />
              </div>
            ) : (
              <p className="relative z-10 mt-2 text-[12px] font-medium text-heading/50">
                {card.caption}
              </p>
            )}
          </div>
        );
      })}
    </div>
  );
}
