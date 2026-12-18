// SuperAdminSecondRow.tsx
//
// Matches the reference screenshot's second row: Student Overview
// (donut), Hostel Occupancy (donut), Hostel Block Overview (progress
// bars), Warden Overview (mini table).
// All four reuse the shared DashboardCard shell and live MongoDB metrics.
"use client";

import { DashboardCard } from "@/components/dashboard/content/DashboardCard";
import { DonutChart } from "@/components/dashboard/content/super-admin/DonutChart";
import { cn } from "@/lib/cn";
import { useSuperAdminDashboard } from "@/hooks/useSuperAdminDashboard";

function LegendDot({ color }: { color: string }) {
  return <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: color }} />;
}

function StudentOverviewCard() {
  const { stats } = useSuperAdminDashboard();
  const overview = stats?.studentOverview ?? { total: 0, allocated: 0, unallocated: 0 };

  return (
    <DashboardCard
      title="Student Overview"
      className="sa-dashboard-card sa-dashboard-card--violet flex h-full flex-col"
      bodyClassName="sa-chart-body flex flex-1 flex-col items-center px-4 pb-5 pt-3"
    >
      <DonutChart
        segments={[
          { value: overview.allocated, color: "#6E42F5" },
          { value: overview.unallocated, color: "#E3D8FB" },
        ]}
        centerValue={String(overview.total)}
        centerLabel="Total Students"
      />
      <div data-fade className="mt-4 flex items-center justify-center gap-5 text-[12.5px] font-semibold text-heading/70">
        <span className="flex items-center gap-1.5">
          <LegendDot color="#6E42F5" />
          Allocated: {overview.allocated}
        </span>
      </div>
    </DashboardCard>
  );
}

function HostelOccupancyCard() {
  const { stats } = useSuperAdminDashboard();
  const occ = stats?.hostelOccupancy ?? {
    occupancyPct: 0,
    totalRooms: 0,
    occupied: 0,
    available: 0,
    occupiedBeds: 0,
    totalBeds: 0,
  };
  const freeBeds = Math.max(0, occ.totalBeds - occ.occupiedBeds);

  return (
    <DashboardCard
      title="Hostel Occupancy"
      className="sa-dashboard-card sa-dashboard-card--pearl flex h-full flex-col"
      bodyClassName="sa-chart-body flex flex-1 flex-col items-center px-4 pb-5 pt-3"
    >
      <DonutChart
        segments={[
          { value: occ.occupiedBeds, color: "#6E42F5" },
          { value: freeBeds, color: "#E3D8FB" },
        ]}
        centerValue={`${occ.occupancyPct}%`}
        centerLabel="Occupancy"
      />
      <div data-fade className="mt-4 flex flex-col items-start gap-1.5 text-[12.5px] font-semibold text-heading/70">
        <span className="flex items-center gap-1.5">
          <LegendDot color="#6E42F5" />
          Beds filled: {occ.occupiedBeds} of {occ.totalBeds}
        </span>
        <span className="flex items-center gap-1.5">
          <LegendDot color="#E3D8FB" />
          Free beds: {freeBeds}
        </span>
        <span className="flex items-center gap-1.5 text-heading/50">
          <LegendDot color="#C4B5FD" />
          {occ.totalRooms} rooms · {occ.occupied} full
        </span>
      </div>
    </DashboardCard>
  );
}

function HostelBlockOverviewCard() {
  const { stats } = useSuperAdminDashboard();
  const blocks = stats?.hostelBlocks ?? [];

  return (
    <DashboardCard
      title="Hostel Block Overview"
      className="sa-dashboard-card sa-dashboard-card--lilac flex h-full flex-col"
      bodyClassName="flex flex-1 flex-col justify-center px-[19px] pb-4 pt-2"
    >
      <div data-rows className="flex flex-col gap-4">
        {blocks.length === 0 ? (
          <p className="py-6 text-center text-[12.5px] font-medium text-heading/45">
            No hostel blocks available
          </p>
        ) : (
          blocks.map((block) => (
            <div key={block.id}>
              <div className="flex items-baseline justify-between gap-3">
                <p className="text-[13px] font-semibold text-heading">{block.name}</p>
                <div className="text-right">
                  <p className="text-[13px] font-bold text-heading">{block.pct}%</p>
                  <p className="text-[11px] font-medium text-heading/45">
                    Rooms: {block.rooms} · {block.secondaryLabel}: {block.secondaryValue}
                  </p>
                </div>
              </div>
              <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-heading/[0.07]">
                <div
                  data-bar
                  className="h-full rounded-full bg-primary"
                  style={{ width: `${block.pct}%` }}
                />
              </div>
            </div>
          ))
        )}
      </div>
    </DashboardCard>
  );
}

const WARDEN_STATUS_STYLES: Record<string, string> = {
  Active: "bg-emerald-500/10 text-emerald-600",
  Inactive: "bg-heading/[0.06] text-heading/45",
};

function WardenOverviewCard() {
  const { stats } = useSuperAdminDashboard();
  const wardenOverview = stats?.wardenOverview ?? {
    total: 0,
    active: 0,
    inactive: 0,
    recent: [],
  };

  return (
    <DashboardCard
      title="Warden Overview"
      className="sa-dashboard-card sa-dashboard-card--mist flex h-full flex-col"
      bodyClassName="flex flex-1 flex-col px-[19px] pb-4 pt-1"
    >
      <p className="text-[12.5px] font-semibold text-heading/60">
        Total: {wardenOverview.total} ({wardenOverview.active} Active
        {wardenOverview.inactive > 0 ? `, ${wardenOverview.inactive} Inactive` : ""})
      </p>

      <div className="mt-3 flex flex-1 flex-col">
        <div className="grid grid-cols-[1fr_auto] gap-2 border-b border-heading/[0.06] pb-2 text-[11px] font-semibold uppercase tracking-wide text-heading/35">
          <span>Warden</span>
          <span>Status</span>
        </div>
        <div data-rows className="flex flex-col divide-y divide-heading/[0.05]">
          {wardenOverview.recent.length === 0 ? (
            <p className="py-6 text-center text-[12.5px] font-medium text-heading/45">
              No wardens registered
            </p>
          ) : (
            wardenOverview.recent.map((row) => (
              <div key={row.id} className="grid grid-cols-[1fr_auto] items-center gap-2 py-2.5">
                <span className="truncate text-[13px] font-semibold text-heading">{row.name}</span>
                <span
                  className={cn(
                    "w-fit rounded-full px-2.5 py-1 text-[11px] font-semibold",
                    WARDEN_STATUS_STYLES[row.status] || WARDEN_STATUS_STYLES.Active
                  )}
                >
                  {row.status}
                </span>
              </div>
            ))
          )}
        </div>
      </div>
    </DashboardCard>
  );
}

export function SuperAdminSecondRow() {
  return (
    <div data-reveal-group className="grid w-full grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4 xl:gap-5 items-stretch">
      <StudentOverviewCard />
      <HostelOccupancyCard />
      <HostelBlockOverviewCard />
      <WardenOverviewCard />
    </div>
  );
}
