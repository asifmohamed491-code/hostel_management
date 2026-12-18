"use client";

import { DashboardCard } from "@/components/dashboard/content/DashboardCard";
import { useWardenAttendanceStats } from "@/hooks/useWardenAttendanceStats";

export function AttendanceRingChart() {
  const { stats } = useWardenAttendanceStats();
  const attendancePct = stats?.todayAttendance?.attendancePct ?? 0;

  // Circle Dimensions
  const size = 160;
  const strokeWidth = 12;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const targetOffset = circumference - (attendancePct / 100) * circumference;

  return (
    <DashboardCard
      title="Attendance Overview"
      className="sa-dashboard-card sa-dashboard-card--violet flex h-full flex-col"
      bodyClassName="sa-chart-body flex flex-1 flex-col items-center justify-center p-6"
    >
      <div className="flex flex-col items-center justify-center">
        {/* Custom SVG Ring animated on reveal (WardenMotion) */}
        <div className="relative flex items-center justify-center">
          <svg width={size} height={size} className="-rotate-90 transform">
            {/* Background Track Circle */}
            <circle
              cx={size / 2}
              cy={size / 2}
              r={radius}
              stroke="currentColor"
              strokeWidth={strokeWidth}
              className="text-slate-100"
              fill="transparent"
            />
            {/* Animated Front Progress Circle */}
            <circle
              data-ring
              cx={size / 2}
              cy={size / 2}
              r={radius}
              stroke="currentColor"
              strokeWidth={strokeWidth}
              strokeDasharray={circumference}
              strokeDashoffset={targetOffset}
              strokeLinecap="round"
              className="text-primary transition-[stroke-dashoffset] duration-700 ease-out"
              fill="transparent"
            />
          </svg>

          {/* Center Text Layout - Clean & Standard Font Weight */}
          <div className="absolute flex flex-col items-center justify-center text-center">
            <span
              data-count
              className="text-xl font-semibold tracking-normal text-slate-800"
            >
              {attendancePct}%
            </span>
            <span className="text-[11px] font-medium tracking-wide text-slate-400 uppercase">
              Present Today
            </span>
          </div>
        </div>

        {/* Minimal Status Badge */}
        <div data-fade className="mt-4 flex items-center gap-2 rounded-full border border-slate-100 bg-slate-50/80 px-3 py-1 shadow-2xs">
          <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
          <span className="text-xs font-medium text-slate-600">
            {attendancePct >= 75 ? "Good Standing" : "Needs Attention"}
          </span>
        </div>
      </div>
    </DashboardCard>
  );
}