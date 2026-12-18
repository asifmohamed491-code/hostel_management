"use client";

// Bar chart of the week's attendance %. Gridlines, axis labels and bars share
// one plot box, so 50 on the axis is half a bar. Mouse: hover a bar. Touch: tap
// a bar to see its value, tap again to hide. Keyboard: each bar is a button.
import { useState } from "react";
import { DashboardCard } from "@/components/dashboard/content/DashboardCard";
import { useWardenAttendanceStats } from "@/hooks/useWardenAttendanceStats";

const TICKS = [100, 75, 50, 25, 0];

export function WeeklyBarChart() {
  const { stats } = useWardenAttendanceStats();
  const data = stats?.weeklyAttendance ?? [];
  const [active, setActive] = useState<string | null>(null);

  return (
    <DashboardCard
      title="Weekly Attendance Bar Chart"
      className="sa-dashboard-card sa-dashboard-card--lilac flex h-full flex-col min-h-[280px]"
      bodyClassName="sa-chart-body flex flex-1 flex-col px-3 pb-4 pt-3 sm:px-5"
    >
      <div className="grid flex-1 grid-cols-[auto_1fr] grid-rows-[1fr_auto] gap-x-2 gap-y-2 pt-2 sm:gap-x-3">
        {/* Y axis, each label centred on its gridline */}
        <div className="relative w-6 select-none text-[10px] font-semibold text-slate-400 sm:w-7 sm:text-[11.5px]">
          {TICKS.map((t) => (
            <span key={t} className="absolute right-0 -translate-y-1/2" style={{ top: `${100 - t}%` }}>
              {t}
            </span>
          ))}
        </div>

        <div className="relative min-h-[190px]" onPointerLeave={(e) => e.pointerType === "mouse" && setActive(null)}>
          {TICKS.map((t) => (
            <div
              key={t}
              aria-hidden
              className="pointer-events-none absolute inset-x-0 border-t border-dashed border-slate-200/80"
              style={{ top: `${100 - t}%` }}
            />
          ))}

          <div className="absolute inset-0 flex justify-around">
            {data.map((point) => {
              const value = Math.min(100, Math.max(0, point.value || 0));
              const on = active === point.label;
              return (
                <button
                  key={point.label}
                  type="button"
                  aria-label={`${point.label}: ${value}% attendance`}
                  aria-pressed={on}
                  onPointerEnter={(e) => e.pointerType === "mouse" && setActive(point.label)}
                  onPointerDown={(e) => {
                    if (e.pointerType !== "mouse") setActive((cur) => (cur === point.label ? null : point.label));
                  }}
                  onFocus={() => setActive(point.label)}
                  onBlur={() => setActive(null)}
                  className="group relative flex h-full w-full max-w-[44px] touch-pan-y justify-center focus-visible:outline-none"
                >
                  {/* Track: the full 0-100 height */}
                  <span
                    className={`relative flex h-full w-full max-w-[22px] items-end overflow-hidden rounded-full p-0.5 transition-colors sm:max-w-[30px] ${
                      on ? "bg-primary/10" : "bg-slate-100/80"
                    } group-focus-visible:outline group-focus-visible:outline-2 group-focus-visible:outline-primary/60`}
                  >
                    {/* Rises inside the clipped track on reveal (DashboardMotion) */}
                    <span
                      data-bar-y
                      style={{ height: `${value}%` }}
                      className={`block w-full rounded-full bg-gradient-to-t from-primary via-purple-500 to-indigo-400 transition-[height,filter,box-shadow] duration-500 ${
                        on ? "shadow-lg shadow-primary/30 brightness-110" : ""
                      }`}
                    />
                  </span>

                  {on && (
                    <span
                      role="status"
                      className="pointer-events-none absolute left-1/2 z-10 -translate-x-1/2 whitespace-nowrap rounded-lg bg-heading px-2.5 py-1.5 text-center text-white shadow-lg"
                      style={
                        // Above the bar, or inside the top of the track for tall bars.
                        value > 78
                          ? { top: "6px" }
                          : { bottom: `calc(${value}% + 8px)` }
                      }
                    >
                      <span className="block text-[10px] font-medium text-white/70">{point.label}</span>
                      <span className="block text-[13px] font-bold">{value}%</span>
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* X axis, each label under its own bar */}
        <div />
        <div className="flex select-none justify-around text-[10.5px] font-semibold text-slate-400 sm:text-[12px]">
          {data.map((point) => (
            <span
              key={point.label}
              className={`w-full max-w-[44px] text-center transition-colors ${active === point.label ? "font-bold text-primary" : ""}`}
            >
              {point.label}
            </span>
          ))}
        </div>
      </div>
    </DashboardCard>
  );
}
