"use client";

import { Clock } from "lucide-react";
import { DashboardCard } from "@/components/dashboard/content/DashboardCard";
import { InitialsAvatar } from "@/components/dashboard/content/InitialsAvatar";
import { useWardenAttendanceStats, type CheckinItem } from "@/hooks/useWardenAttendanceStats";

export function RecentCheckins() {
  const { stats } = useWardenAttendanceStats();

  // Deduplicate by record id and student name, maximum 3 items, no scrollbar
  const seenIds = new Set<string>();
  const seenStudents = new Set<string>();
  const checkins: CheckinItem[] = [];
  for (const item of stats?.recentCheckins || []) {
    const studentKey = item.name.trim().toLowerCase();
    if (!seenIds.has(item.id) && !seenStudents.has(studentKey)) {
      seenIds.add(item.id);
      seenStudents.add(studentKey);
      checkins.push(item);
      if (checkins.length === 3) break;
    }
  }

  return (
    <DashboardCard
      title="Recent Check-ins"
      className="sa-dashboard-card sa-dashboard-card--mist flex h-full flex-col overflow-hidden"
      bodyClassName="flex flex-1 flex-col px-4 pb-4 pt-3 sm:px-5 overflow-hidden"
    >
      <div className="flex flex-1 flex-col">
        {/* Table Header */}
        <div className="flex items-center justify-between border-b border-slate-100 pb-2 text-[11px] font-bold uppercase tracking-wider text-slate-400 shrink-0">
          <span>Student Name</span>
          <span>Check-in</span>
        </div>

        {/* Check-ins List - Starts immediately from TOP, exactly <= 3 items visible, no scrollbar */}
        {checkins.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center py-6 text-center text-slate-400">
            <Clock className="h-7 w-7 stroke-1 text-slate-300 mb-1" />
            <p className="text-xs font-semibold text-slate-500">No recent check-ins</p>
            <p className="text-[11px] text-slate-400">Check-ins will appear here as students mark attendance</p>
          </div>
        ) : (
          <div data-rows className="flex flex-col justify-start gap-2 pt-2.5 pb-1">
            {checkins.map((item) => (
              <div
                key={item.id}
                className="group flex items-center gap-2.5 rounded-xl p-2 transition-colors duration-200 hover:bg-slate-50/80"
              >
                {/* Avatar */}
                <InitialsAvatar initials={item.initials} size={36} />

                {/* Student Details */}
                <div className="min-w-0 flex-1">
                  <p className="line-clamp-2 break-words text-[13px] font-semibold leading-snug text-slate-800 transition-colors group-hover:text-primary">
                    {item.name}
                  </p>
                  <p className="truncate text-[11px] font-medium text-slate-400">
                    {item.room}
                  </p>
                </div>

                {/* Time Pill */}
                <span className="shrink-0 whitespace-nowrap rounded-full border border-slate-100 bg-slate-50/80 px-2 py-1 text-[10.5px] font-semibold text-slate-500 shadow-2xs group-hover:border-primary/20 group-hover:bg-primary/5 group-hover:text-primary transition-colors">
                  {item.time}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </DashboardCard>
  );
}