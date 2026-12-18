"use client";

// Line chart of the week's attendance %. Everything (line, dots, labels,
// tooltip) is placed in the same percentage space, so it stays aligned at any
// card size. Mouse: hover snaps to the nearest day. Touch: tap a day to see its
// value, tap again to hide. Keyboard: each day is a focusable button.
import { useRef, useState, type PointerEvent } from "react";
import { DashboardCard } from "@/components/dashboard/content/DashboardCard";
import { useWardenAttendanceStats } from "@/hooks/useWardenAttendanceStats";

const TICKS = [100, 75, 50, 25, 0];
const INSET_X = 5; // % kept free at each side so the end dots are not clipped
const TOP = 8; // % above the 100 line
const BOTTOM = 92; // % at the 0 line

const yOf = (value: number) => TOP + (1 - Math.min(100, Math.max(0, value)) / 100) * (BOTTOM - TOP);

function smoothPath(points: { x: number; y: number }[]) {
  const first = points[0];
  if (!first) return "";
  let d = `M ${first.x},${first.y}`;
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i]!;
    const b = points[i + 1]!;
    const cx = (a.x + b.x) / 2;
    d += ` C ${cx},${a.y} ${cx},${b.y} ${b.x},${b.y}`;
  }
  return d;
}

export function AttendanceTrendChart() {
  const { stats } = useWardenAttendanceStats();
  const data = stats?.weeklyAttendance ?? [];
  const [active, setActive] = useState<number | null>(null);
  const plotRef = useRef<HTMLDivElement>(null);

  // Days later in the week keep their axis label but are not plotted, so the
  // line does not dive to 0% for days that have not happened yet.
  const todayKey = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
  const slots = data.map((d, i) => ({
    x: data.length > 1 ? INSET_X + (i / (data.length - 1)) * (100 - INSET_X * 2) : 50,
    y: yOf(d?.value || 0),
    value: d?.value || 0,
    label: d?.label || "",
    upcoming: !!d?.date && d.date > todayKey,
  }));
  const points = slots.filter((slot) => !slot.upcoming);
  const line = smoothPath(points);
  const last = points[points.length - 1];
  const area = line && last ? `${line} L ${last.x},${BOTTOM} L ${points[0]!.x},${BOTTOM} Z` : "";

  const nearest = (e: PointerEvent<HTMLDivElement>) => {
    const box = plotRef.current?.getBoundingClientRect();
    if (!box || points.length === 0) return null;
    const x = ((e.clientX - box.left) / box.width) * 100;
    let best = 0;
    points.forEach((p, i) => {
      if (Math.abs(p.x - x) < Math.abs(points[best]!.x - x)) best = i;
    });
    return best;
  };

  const point = active !== null ? points[active] : undefined;

  return (
    <DashboardCard
      title="Attendance Trend Chart"
      className="sa-dashboard-card sa-dashboard-card--pearl flex h-full flex-col min-h-[280px]"
      bodyClassName="sa-chart-body flex flex-1 flex-col px-4 pb-5 pt-4 sm:px-6"
    >
      <div className="grid flex-1 grid-cols-[auto_1fr] grid-rows-[1fr_auto] gap-x-3 gap-y-2">
        {/* Y axis, each label centred on its gridline */}
        <div className="relative w-6 select-none text-[10px] font-semibold text-slate-400 sm:w-7 sm:text-[11.5px]">
          {TICKS.map((t) => (
            <span key={t} className="absolute right-0 -translate-y-1/2" style={{ top: `${yOf(t)}%` }}>
              {t}
            </span>
          ))}
        </div>

        <div
          ref={plotRef}
          className="relative min-h-[190px] touch-pan-y"
          onPointerMove={(e) => {
            if (e.pointerType === "mouse") setActive(nearest(e));
          }}
          onPointerLeave={(e) => {
            if (e.pointerType === "mouse") setActive(null);
          }}
          onPointerDown={(e) => {
            if (e.pointerType === "mouse") return;
            const i = nearest(e);
            setActive((current) => (current === i ? null : i));
          }}
        >
          {TICKS.map((t) => (
            <div
              key={t}
              aria-hidden
              className="pointer-events-none absolute inset-x-0 border-t border-dashed border-slate-200/80"
              style={{ top: `${yOf(t)}%` }}
            />
          ))}

          {point && (
            <div
              aria-hidden
              className="pointer-events-none absolute bottom-[8%] top-[8%] w-px -translate-x-1/2 bg-gradient-to-b from-primary/0 via-primary/35 to-primary/0"
              style={{ left: `${point.x}%` }}
            />
          )}

          <svg
            data-wipe
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            aria-hidden
            className="pointer-events-none absolute inset-0 h-full w-full overflow-visible"
          >
            <defs>
              <linearGradient id="trendFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#7c5cd6" stopOpacity="0.3" />
                <stop offset="100%" stopColor="#7c5cd6" stopOpacity="0" />
              </linearGradient>
            </defs>
            {area && <path d={area} fill="url(#trendFill)" />}
            {line && (
              <path
                d={line}
                fill="none"
                stroke="#7c5cd6"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                vectorEffect="non-scaling-stroke"
              />
            )}
          </svg>

          {points.map((p, i) => (
            <button
              key={p.label || i}
              type="button"
              data-fade
              aria-label={`${p.label}: ${p.value}% attendance`}
              aria-pressed={active === i}
              onFocus={() => setActive(i)}
              onBlur={() => setActive(null)}
              onClick={(e) => e.preventDefault()}
              className="absolute flex h-7 w-7 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary/60"
              style={{ left: `${p.x}%`, top: `${p.y}%` }}
            >
              <span
                className={`block rounded-full border-[2.5px] border-[#7c5cd6] bg-white transition-[width,height,box-shadow] duration-200 ${
                  active === i ? "h-4 w-4 shadow-[0_0_0_6px_rgba(124,92,214,0.18)]" : "h-2.5 w-2.5"
                }`}
              />
            </button>
          ))}

          {point && (
            <div
              role="status"
              className="pointer-events-none absolute z-10 whitespace-nowrap rounded-lg bg-heading px-2.5 py-1.5 text-center text-white shadow-lg"
              style={{
                left: `${Math.min(88, Math.max(12, point.x))}%`,
                top: `${point.y}%`,
                // Above the dot, or below it when the dot is near the top.
                transform: point.y < 30 ? "translate(-50%, 16px)" : "translate(-50%, calc(-100% - 16px))",
              }}
            >
              <span className="block text-[10px] font-medium text-white/70">{point.label}</span>
              <span className="block text-[13px] font-bold">{point.value}%</span>
            </div>
          )}
        </div>

        {/* X axis, each label under its own dot */}
        <div />
        <div className="relative h-5 select-none text-[10.5px] font-semibold text-slate-400 sm:text-[12px]">
          {slots.map((p, i) => (
            <span
              key={p.label || i}
              className={`absolute -translate-x-1/2 transition-colors ${point?.label === p.label ? "font-bold text-primary" : p.upcoming ? "text-slate-300" : ""}`}
              style={{ left: `${p.x}%` }}
            >
              {p.label}
            </span>
          ))}
        </div>
      </div>
    </DashboardCard>
  );
}
