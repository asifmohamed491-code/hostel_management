"use client";

import { useState } from "react";
import { DashboardCard } from "@/components/dashboard/content/DashboardCard";
import { useWardenAttendanceStats } from "@/hooks/useWardenAttendanceStats";

export function WeeklyBarChart() {
  const [hoveredBar, setHoveredBar] = useState<{
    label: string;
    value: number;
  } | null>(null);

  const { stats } = useWardenAttendanceStats();
  const data = stats?.weeklyAttendance && stats.weeklyAttendance.length > 0 ? stats.weeklyAttendance : [];

  return (
    <DashboardCard
      title="Weekly Attendance Bar Chart"
      className="sa-dashboard-card sa-dashboard-card--lilac flex h-full flex-col min-h-[280px]"
      bodyClassName="sa-chart-body flex flex-1 flex-col px-3 pb-4 pt-3 sm:px-5"
    >
      <div className="flex flex-1 flex-col justify-between">
        {/* Main Chart Area */}
        <div className="relative flex min-h-[200px] flex-1 gap-2 sm:gap-3">
          {/* Y-Axis Labels */}
          <div className="flex flex-col justify-between py-1 text-[10px] font-semibold text-slate-400 select-none sm:text-[11.5px]">
            <span>100</span>
            <span>75</span>
            <span>50</span>
            <span>25</span>
            <span>0</span>
          </div>

          {/* Bar Chart Container */}
          <div className="relative flex flex-1 items-end justify-between gap-1.5 sm:gap-3 pt-3">
            {/* Horizontal Gridlines */}
            <div className="pointer-events-none absolute inset-0 flex flex-col justify-between py-1">
              {[0, 25, 50, 75, 100].map((val) => (
                <div
                  key={val}
                  className="w-full border-b border-dashed border-slate-100"
                />
              ))}
            </div>

            {/* Bars Column */}
            {data.map((point) => (
              <div
                key={point.label}
                className="group relative flex h-full flex-1 flex-col items-center justify-end z-10"
                onMouseEnter={() => setHoveredBar(point)}
                onMouseLeave={() => setHoveredBar(null)}
              >
                {/* Outer Track Bar */}
                <div className="relative flex h-full w-full max-w-[22px] sm:max-w-[32px] items-end overflow-hidden rounded-full bg-slate-100/80 p-0.5">
                  {/* Rises inside the clipped track on reveal (WardenMotion) */}
                  <div
                    data-bar-y
                    style={{ height: `${point.value || 0}%` }}
                    className="w-full transition-[height] duration-500 rounded-full bg-gradient-to-t from-primary via-purple-500 to-indigo-400 hover:brightness-110 hover:shadow-lg hover:shadow-primary/30"
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* X-Axis Day Labels */}
        <div className="mt-3 flex pl-6 sm:pl-8 text-[10.5px] font-semibold text-slate-400 sm:text-[12px]">
          {data.map((point) => (
            <span
              key={point.label}
              className={`flex-1 text-center transition-transform duration-200 ${
                hoveredBar?.label === point.label
                  ? "text-primary font-bold scale-110"
                  : ""
              }`}
            >
              {point.label}
            </span>
          ))}
        </div>
      </div>
    </DashboardCard>
  );
}