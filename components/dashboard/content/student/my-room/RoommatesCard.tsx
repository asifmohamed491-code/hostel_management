import { Users } from "lucide-react";

import { DashboardCard } from "@/components/dashboard/content/DashboardCard";
import { InitialsAvatar } from "@/components/dashboard/content/InitialsAvatar";
import type { Roommate } from "@/lib/student-my-room";

// The User model has no profile photo, so initials are shown.
function initials(name: string): string {
  const parts = name.trim().split(/\s+/);
  return `${parts[0]?.[0] ?? ""}${parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? "") : ""}`.toUpperCase();
}

export function RoommatesCard({ roommates }: { roommates: Roommate[] }) {
  return (
    <DashboardCard
      title="My Roommates"
      subtitle={`${roommates.length} ${roommates.length === 1 ? "student" : "students"} sharing your room`}
      icon={<Users className="h-[18px] w-[18px]" />}
      className="sa-dashboard-card sa-dashboard-card--mist"
      bodyClassName="px-[15px] py-4 sm:px-[19px] sm:py-5"
    >
      {roommates.length === 0 ? (
        <div className="flex flex-col items-center gap-2 py-8 text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
            <Users className="h-5 w-5" />
          </span>
          <p className="text-[15px] font-semibold text-heading">No roommates yet</p>
          <p className="max-w-sm text-[12.5px] font-medium text-heading/50">
            No other students are assigned to your room.
          </p>
        </div>
      ) : (
        <ul className="grid grid-cols-1 gap-2.5 md:grid-cols-2 xl:grid-cols-3">
          {roommates.map((mate) => (
            <li
              key={mate.id}
              className="sa-student-action-btn flex items-start gap-3 rounded-2xl border border-slate-200/80 bg-white/80 p-3.5 backdrop-blur-md"
            >
              <InitialsAvatar initials={initials(mate.fullName)} size={44} />
              <div className="min-w-0 flex-1">
                <p className="break-words text-[14px] font-semibold text-heading">{mate.fullName}</p>
                <dl className="mt-1.5 flex flex-col gap-1 text-[12px]">
                  {[
                    ["Register No", mate.registerNumber],
                    ["Department", mate.department],
                    ["Academic Year", mate.year],
                  ].map(([label, value]) => (
                    <div key={label} className="flex justify-between gap-3">
                      <dt className="shrink-0 font-medium text-heading/45">{label}</dt>
                      <dd className="min-w-0 break-words text-right font-semibold text-heading/80">
                        {value ?? "Not recorded"}
                      </dd>
                    </div>
                  ))}
                </dl>
              </div>
            </li>
          ))}
        </ul>
      )}
    </DashboardCard>
  );
}
