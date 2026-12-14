"use client";

// Occupancy Report (Phase 1): preview data only, nothing from the database.
import { useMemo, useState } from "react";
import { BedDouble, BedSingle, Building2, DoorClosed, Eye, Percent, RotateCcw, Search, UserCheck } from "lucide-react";

import { DashboardCard } from "@/components/dashboard/content/DashboardCard";
import { BarChart, DonutChart } from "@/components/dashboard/content/reports/ReportCharts";
import { EmptyNote, FIELD, GLASS, Pager, ReportHeader, ReportSkeleton, StatCards, usePreview } from "@/components/dashboard/content/reports/ReportParts";
import { RoomModal as Modal } from "@/components/dashboard/content/super-admin/rooms/RoomModal";
import { cn } from "@/lib/cn";
import { formatFloor } from "@/lib/hostel-rooms";
import {
  OCCUPANCY_LABEL,
  fmtPct,
  occupancyBy,
  occupancyStatus,
  occupancyTotals,
  previewRooms,
  statusCounts,
  type OccupancyStatus,
  type PreviewRoom,
} from "@/lib/reports-preview";
import { exportExcel, exportPdf, type Section } from "@/lib/report-preview-export";

const NONE = { block: "all", floor: "all", status: "all", query: "" };
const PAGE = 10;
const TONE: Record<OccupancyStatus, string> = {
  full: "border-primary/40 bg-primary/10 text-primary",
  partial: "border-amber-300 bg-amber-50 text-amber-800",
  vacant: "border-slate-200 bg-slate-100 text-slate-600",
};

function StatusPill({ status }: { status: OccupancyStatus }) {
  return <span className={cn("whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[11px] font-semibold", TONE[status])}>{OCCUPANCY_LABEL[status]}</span>;
}

export function OccupancyReport() {
  const { data: rooms, refreshing, refresh, at } = usePreview(previewRooms);
  const [filters, setFilters] = useState(NONE);
  const [page, setPage] = useState(1);
  const [block, setBlock] = useState<string | null>(null);
  const [room, setRoom] = useState<PreviewRoom | null>(null);
  const [exporting, setExporting] = useState<"pdf" | "xlsx" | null>(null);

  const all = useMemo(() => rooms ?? [], [rooms]);
  const shown = useMemo(() => {
    const needle = filters.query.trim().toLowerCase();
    return all.filter(
      (r) =>
        (filters.block === "all" || r.block === filters.block) &&
        (filters.floor === "all" || r.floor === Number(filters.floor)) &&
        (filters.status === "all" || occupancyStatus(r) === filters.status) &&
        (!needle || r.roomNumber.toLowerCase().includes(needle))
    );
  }, [all, filters]);

  if (!rooms) return <ReportSkeleton />;

  const totals = occupancyTotals(shown);
  const blocks = occupancyBy(shown, "block");
  const statuses = statusCounts(shown);
  const blockNames = [...new Set(all.map((r) => r.block))].sort();
  const floors = [...new Set(all.map((r) => r.floor))].sort();
  const active = JSON.stringify(filters) !== JSON.stringify(NONE);
  const pages = Math.max(1, Math.ceil(shown.length / PAGE));
  const current = Math.min(page, pages);
  const pageRows = shown.slice((current - 1) * PAGE, current * PAGE);
  const set = (patch: Partial<typeof NONE>) => {
    setFilters({ ...filters, ...patch });
    setPage(1);
  };

  const stats = [
    { label: "Total Hostel Blocks", value: totals.blocks, caption: "blocks in view", Icon: Building2 },
    { label: "Total Rooms", value: totals.rooms, caption: "rooms in view", Icon: DoorClosed },
    { label: "Total Bed Capacity", value: totals.capacity, caption: "beds in all rooms", Icon: BedDouble },
    { label: "Occupied Beds", value: totals.occupied, caption: "beds in use", Icon: UserCheck },
    { label: "Available Beds", value: totals.available, caption: "beds free", Icon: BedSingle },
    { label: "Overall Occupancy", value: fmtPct(totals.pct), caption: "occupied / capacity", Icon: Percent },
  ];

  const sections = (): Section[] => [
    {
      heading: "Summary",
      head: ["Hostel Blocks", "Rooms", "Bed Capacity", "Occupied Beds", "Available Beds", "Occupancy %"],
      body: [[totals.blocks, totals.rooms, totals.capacity, totals.occupied, totals.available, fmtPct(totals.pct)]],
    },
    {
      heading: "Block-wise",
      head: ["Hostel Block", "Total Rooms", "Bed Capacity", "Occupied Beds", "Available Beds", "Occupancy %"],
      body: [...blocks.map((b) => [String(b.name), b.rooms, b.capacity, b.occupied, b.available, fmtPct(b.pct)]), ["Total", totals.rooms, totals.capacity, totals.occupied, totals.available, fmtPct(totals.pct)]],
    },
    {
      heading: "Rooms",
      head: ["Room Number", "Hostel Block", "Floor", "Capacity", "Occupied", "Available", "Status"],
      body: shown.map((r) => [r.roomNumber, r.block, formatFloor(r.floor), r.capacity, r.occupied, r.capacity - r.occupied, OCCUPANCY_LABEL[occupancyStatus(r)]]),
    },
  ];

  async function download(format: "pdf" | "xlsx") {
    setExporting(format);
    try {
      if (format === "pdf") await exportPdf("occupancy-report", "Occupancy Report", sections());
      else await exportExcel("occupancy-report", sections());
    } finally {
      setExporting(null);
    }
  }

  const detail = block ? occupancyBy(all.filter((r) => r.block === block), "floor") : [];
  const detailTotals = block ? occupancyTotals(all.filter((r) => r.block === block)) : null;

  return (
    <div className="flex w-full flex-col gap-4 pt-4 xl:pt-5">
      <ReportHeader title="Occupancy Report" subtitle="Bed capacity and occupancy across hostel blocks and rooms." at={at} refreshing={refreshing} onRefresh={refresh} onExport={download} exporting={exporting} disabled={shown.length === 0} />

      <DashboardCard title="Filters" className="sa-dashboard-card sa-dashboard-card--pearl" bodyClassName="px-[15px] py-4 sm:px-[19px]">
        <div className="grid grid-cols-2 gap-2.5 md:grid-cols-3 xl:grid-cols-[1fr_repeat(3,minmax(0,12rem))_auto]">
          <label className="relative col-span-2 block md:col-span-3 xl:col-span-1">
            <span className="sr-only">Search rooms</span>
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-heading/40" />
            <input type="search" value={filters.query} maxLength={20} onChange={(e) => set({ query: e.target.value })} placeholder="Search by room number" className={`${FIELD} pl-9`} />
          </label>
          <select aria-label="Hostel block" value={filters.block} onChange={(e) => set({ block: e.target.value })} className={FIELD}>
            <option value="all">All Blocks</option>
            {blockNames.map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </select>
          <select aria-label="Floor" value={filters.floor} onChange={(e) => set({ floor: e.target.value })} className={FIELD}>
            <option value="all">All Floors</option>
            {floors.map((f) => (
              <option key={f} value={f}>
                {formatFloor(f)}
              </option>
            ))}
          </select>
          <select aria-label="Occupancy status" value={filters.status} onChange={(e) => set({ status: e.target.value })} className={FIELD}>
            <option value="all">All Occupancy</option>
            {(Object.keys(OCCUPANCY_LABEL) as OccupancyStatus[]).map((s) => (
              <option key={s} value={s}>
                {OCCUPANCY_LABEL[s]}
              </option>
            ))}
          </select>
          <button type="button" className={GLASS} disabled={!active} onClick={() => { setFilters(NONE); setPage(1); }}>
            <RotateCcw className="h-3.5 w-3.5" />
            Reset
          </button>
        </div>
      </DashboardCard>

      {shown.length === 0 ? (
        <DashboardCard className="sa-dashboard-card sa-dashboard-card--pearl" bodyClassName="px-4">
          <EmptyNote>No rooms match your filters. Reset the filters to see the full report.</EmptyNote>
        </DashboardCard>
      ) : (
        <>
          <StatCards stats={stats} />

          <DashboardCard title="Block-wise Occupancy" subtitle="Select a block for its floor-wise details" icon={<Building2 className="h-[18px] w-[18px]" />} className="sa-dashboard-card sa-dashboard-card--pearl" bodyClassName="px-[15px] py-4 sm:px-[19px]">
            <div className="oasys-scrollbar overflow-x-auto">
              <table className="w-full min-w-[640px] text-left text-[12.5px]">
                <thead>
                  <tr className="text-[11px] font-semibold uppercase tracking-wide text-heading/45">
                    {["Hostel Block", "Total Rooms", "Bed Capacity", "Occupied Beds", "Available Beds", "Occupancy"].map((h) => (
                      <th key={h} scope="col" className="px-3 pb-2">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {blocks.map((b) => (
                    <tr key={String(b.name)} className="border-t border-slate-200/70">
                      <th scope="row" className="px-3 py-2.5 text-left">
                        <button type="button" className="font-semibold text-primary hover:underline" onClick={() => setBlock(String(b.name))} aria-label={`View details for ${b.name}`}>
                          {b.name}
                        </button>
                      </th>
                      <td className="px-3 tabular-nums">{b.rooms}</td>
                      <td className="px-3 tabular-nums">{b.capacity}</td>
                      <td className="px-3 tabular-nums">{b.occupied}</td>
                      <td className="px-3 tabular-nums">{b.available}</td>
                      <td className="px-3 font-semibold tabular-nums">{fmtPct(b.pct)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t-2 border-primary/30 font-semibold text-heading">
                    <th scope="row" className="px-3 py-2.5 text-left">
                      Total
                    </th>
                    <td className="px-3 tabular-nums">{totals.rooms}</td>
                    <td className="px-3 tabular-nums">{totals.capacity}</td>
                    <td className="px-3 tabular-nums">{totals.occupied}</td>
                    <td className="px-3 tabular-nums">{totals.available}</td>
                    <td className="px-3 tabular-nums">{fmtPct(totals.pct)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </DashboardCard>

          <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
            <DashboardCard title="Occupancy by Block" subtitle="Occupancy percentage" className="sa-dashboard-card sa-dashboard-card--pearl" bodyClassName="px-[15px] py-4">
              <BarChart label="Occupancy percentage by block" max={100} data={blocks.map((b) => ({ label: String(b.name), value: b.pct, note: fmtPct(b.pct) }))} />
            </DashboardCard>
            <DashboardCard title="Occupied vs Available Beds" className="sa-dashboard-card sa-dashboard-card--pearl" bodyClassName="px-[15px] py-4">
              <DonutChart
                label="Occupied and available beds"
                centre={fmtPct(totals.pct)}
                caption="occupied"
                slices={[
                  { label: "Occupied beds", value: totals.occupied, tone: "stroke-primary", dot: "bg-primary" },
                  { label: "Available beds", value: totals.available, tone: "stroke-primary/25", dot: "bg-primary/25" },
                ]}
              />
            </DashboardCard>
            <DashboardCard title="Room Occupancy Distribution" className="sa-dashboard-card sa-dashboard-card--pearl" bodyClassName="px-[15px] py-4">
              <DonutChart
                label="Rooms by occupancy status"
                centre={String(totals.rooms)}
                caption="rooms"
                slices={[
                  { label: OCCUPANCY_LABEL.full, value: statuses.full, tone: "stroke-primary", dot: "bg-primary" },
                  { label: OCCUPANCY_LABEL.partial, value: statuses.partial, tone: "stroke-amber-400", dot: "bg-amber-400" },
                  { label: OCCUPANCY_LABEL.vacant, value: statuses.vacant, tone: "stroke-slate-300", dot: "bg-slate-300" },
                ]}
              />
            </DashboardCard>
          </div>

          <DashboardCard title="Room-wise Occupancy" subtitle={`Showing ${shown.length} rooms`} icon={<DoorClosed className="h-[18px] w-[18px]" />} className="sa-dashboard-card sa-dashboard-card--pearl" bodyClassName="flex flex-col gap-4 px-[15px] py-4 sm:px-[19px]">
            <div className="oasys-scrollbar hidden overflow-x-auto md:block">
              <table className="w-full min-w-[720px] text-left text-[12.5px]">
                <thead>
                  <tr className="text-[11px] font-semibold uppercase tracking-wide text-heading/45">
                    {["Room Number", "Hostel Block", "Floor", "Capacity", "Occupied", "Available", "Status", "Action"].map((h) => (
                      <th key={h} scope="col" className="px-3 pb-2">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {pageRows.map((r) => (
                    <tr key={r.roomNumber} className="border-t border-slate-200/70">
                      <th scope="row" className="px-3 py-2.5 text-left font-semibold text-heading">
                        {r.roomNumber}
                      </th>
                      <td className="px-3">{r.block}</td>
                      <td className="px-3">{formatFloor(r.floor)}</td>
                      <td className="px-3 tabular-nums">{r.capacity}</td>
                      <td className="px-3 tabular-nums">{r.occupied}</td>
                      <td className="px-3 tabular-nums">{r.capacity - r.occupied}</td>
                      <td className="px-3">
                        <StatusPill status={occupancyStatus(r)} />
                      </td>
                      <td className="px-3">
                        <button type="button" className={GLASS} onClick={() => setRoom(r)} aria-label={`View room ${r.roomNumber}`}>
                          <Eye className="h-3.5 w-3.5" />
                          View
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <ul className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 md:hidden">
              {pageRows.map((r) => (
                <li key={r.roomNumber} className="sa-student-action-btn flex flex-col gap-2 rounded-2xl border border-slate-200/80 bg-white/80 p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[14px] font-semibold text-heading">{r.roomNumber}</span>
                    <StatusPill status={occupancyStatus(r)} />
                  </div>
                  <p className="text-[12px] font-medium text-heading/60">
                    {r.block}, {formatFloor(r.floor)} floor
                  </p>
                  <p className="text-[12px] font-medium text-heading/70">
                    Capacity {r.capacity}, occupied {r.occupied}, available {r.capacity - r.occupied}
                  </p>
                  <button type="button" className={GLASS} onClick={() => setRoom(r)} aria-label={`View room ${r.roomNumber}`}>
                    <Eye className="h-3.5 w-3.5" />
                    View
                  </button>
                </li>
              ))}
            </ul>
            <Pager page={current} pages={pages} onPage={setPage} />
          </DashboardCard>
        </>
      )}

      {block && detailTotals && (
        <Modal title={block} description="Floor-wise occupancy (preview data)" icon={<Building2 className="h-[18px] w-[18px]" />} onClose={() => setBlock(null)}>
          <p className="text-[12.5px] font-medium text-heading/70">
            {detailTotals.rooms} rooms, {detailTotals.capacity} beds, {detailTotals.occupied} occupied, {detailTotals.available} available ({fmtPct(detailTotals.pct)}).
          </p>
          <table className="mt-3 w-full text-left text-[12.5px]">
            <thead>
              <tr className="text-[11px] font-semibold uppercase tracking-wide text-heading/45">
                {["Floor", "Rooms", "Capacity", "Occupied", "Occupancy"].map((h) => (
                  <th key={h} scope="col" className="pb-1.5 pr-2">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {detail.map((f) => (
                <tr key={String(f.name)} className="border-t border-slate-200/70">
                  <th scope="row" className="py-2 pr-2 text-left">
                    {formatFloor(Number(f.name))}
                  </th>
                  <td className="tabular-nums">{f.rooms}</td>
                  <td className="tabular-nums">{f.capacity}</td>
                  <td className="tabular-nums">{f.occupied}</td>
                  <td className="font-semibold tabular-nums">{fmtPct(f.pct)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-3 text-[12px] font-medium text-heading/60">
            Fully occupied {statusCounts(all.filter((r) => r.block === block)).full}, partially occupied {statusCounts(all.filter((r) => r.block === block)).partial}, vacant {statusCounts(all.filter((r) => r.block === block)).vacant}.
          </p>
          <button type="button" data-autofocus className={`${GLASS} mt-4 w-full`} onClick={() => setBlock(null)}>
            Close
          </button>
        </Modal>
      )}

      {room && (
        <Modal title={`Room ${room.roomNumber}`} description="Room occupancy (preview data)" icon={<DoorClosed className="h-[18px] w-[18px]" />} onClose={() => setRoom(null)}>
          <div className="flex flex-col gap-3">
            <StatusPill status={occupancyStatus(room)} />
            <dl className="grid grid-cols-2 gap-2">
              {[
                ["Hostel Block", room.block],
                ["Floor", formatFloor(room.floor)],
                ["Capacity", room.capacity],
                ["Occupied Beds", room.occupied],
                ["Available Beds", room.capacity - room.occupied],
                ["Occupancy", fmtPct((room.occupied / room.capacity) * 100)],
              ].map(([label, value]) => (
                <div key={label} className="rounded-xl border border-slate-200/80 bg-white/80 px-3 py-2">
                  <dt className="text-[11px] font-medium text-heading/45">{label}</dt>
                  <dd className="mt-0.5 text-[13px] font-semibold text-heading">{value}</dd>
                </div>
              ))}
            </dl>
            <ul aria-label="Beds" className="flex flex-wrap gap-2">
              {Array.from({ length: room.capacity }, (_, i) => (
                <li key={i} className={cn("flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-[12px] font-semibold", i < room.occupied ? "border-primary/40 bg-primary/10 text-primary" : "border-slate-200 bg-white/70 text-heading/50")}>
                  <BedSingle className="h-3.5 w-3.5" aria-hidden />
                  Bed {i + 1}: {i < room.occupied ? "Occupied" : "Vacant"}
                </li>
              ))}
            </ul>
          </div>
          <button type="button" data-autofocus className={`${GLASS} mt-4 w-full`} onClick={() => setRoom(null)}>
            Close
          </button>
        </Modal>
      )}
    </div>
  );
}
