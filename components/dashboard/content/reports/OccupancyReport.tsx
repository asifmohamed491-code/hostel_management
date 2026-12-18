"use client";

// Occupancy Report: live data from /api/warden/reports/occupancy (MongoDB).
import { Select } from "@/components/ThemedSelect";
import { useEffect, useState } from "react";
import { BedDouble, BedSingle, Building2, DoorClosed, Eye, Percent, RotateCcw, Search, UserCheck } from "lucide-react";

import { DashboardCard } from "@/components/dashboard/content/DashboardCard";
import { BarChart, DonutChart } from "@/components/dashboard/content/reports/ReportCharts";
import { EmptyNote, FIELD, GLASS, Pager, ReportHeader, ReportSkeleton, StatCards } from "@/components/dashboard/content/reports/ReportParts";
import { LoadError } from "@/components/dashboard/content/rules/RulesParts";
import { RoomModal as Modal } from "@/components/dashboard/content/super-admin/rooms/RoomModal";
import { DashboardReveal, DashboardSwap } from "@/components/dashboard/motion/DashboardMotion";
import { fetchAll, useOccupancyReport } from "@/hooks/useReports";
import { cn } from "@/lib/cn";
import { formatFloor } from "@/lib/hostel-rooms";
import { OCCUPANCY_LABEL, fmtPct, type OccupancyReportResponse, type OccupancyRoom, type OccupancyStatus } from "@/lib/reports";
import { exportExcel, exportPdf, type ExportMeta, type Section } from "@/lib/report-export-files";

const NONE = { block: "all", floor: "all", status: "all", query: "" };
const TONE: Record<OccupancyStatus, string> = {
  full: "border-primary/40 bg-primary/10 text-primary",
  partial: "border-amber-300 bg-amber-50 text-amber-800",
  vacant: "border-slate-200 bg-slate-100 text-slate-600",
};

function StatusPill({ status }: { status: OccupancyStatus }) {
  return <span className={cn("whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[11px] font-semibold", TONE[status])}>{OCCUPANCY_LABEL[status]}</span>;
}

const floorLabel = (f: number | null) => (f === null ? "Not set" : formatFloor(f));

export function OccupancyReport() {
  const [filters, setFilters] = useState(NONE);
  const [search, setSearch] = useState(""); // debounced copy of filters.query
  const [page, setPage] = useState(1);
  const [block, setBlock] = useState<string | null>(null);
  const [room, setRoom] = useState<OccupancyRoom | null>(null);
  const [exporting, setExporting] = useState<"pdf" | "xlsx" | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);

  const params = new URLSearchParams({ page: String(page), limit: "10", query: search });
  if (filters.block !== "all") params.set("block", filters.block);
  if (filters.floor !== "all") params.set("floor", filters.floor);
  if (filters.status !== "all") params.set("status", filters.status);
  const { data, ready, error, reload } = useOccupancyReport(params);

  useEffect(() => {
    const timer = setTimeout(() => setSearch(filters.query.trim()), 300);
    return () => clearTimeout(timer);
  }, [filters.query]);

  useEffect(() => {
    // The server clamps an out-of-range page; only trust a response for the current request.
    if (data && ready && data.page !== page) setPage(data.page);
  }, [data, ready, page]);

  if (!data) {
    return (
      <div className="flex w-full flex-col gap-4 pt-4 xl:pt-5">
        {error ? <LoadError message={error} onRetry={reload} /> : <ReportSkeleton />}
      </div>
    );
  }

  const { summary, overall, blocks, statuses, rooms } = data;
  const active = data.filtersActive || filters.query !== "";
  const set = (patch: Partial<typeof NONE>) => {
    setFilters({ ...filters, ...patch });
    setPage(1);
  };

  const stats = [
    { label: "Total Hostel Blocks", value: summary.blocks, caption: "blocks in view", Icon: Building2 },
    { label: "Total Rooms", value: summary.rooms, caption: "rooms in view", Icon: DoorClosed },
    { label: "Total Bed Capacity", value: summary.capacity, caption: "beds in all rooms", Icon: BedDouble },
    { label: "Occupied Beds", value: summary.occupied, caption: "beds in use", Icon: UserCheck },
    { label: "Available Beds", value: summary.available, caption: "beds free", Icon: BedSingle },
    { label: "Overall Occupancy", value: fmtPct(summary.pct), caption: "occupied / capacity", Icon: Percent },
  ];

  const filterText = [filters.block !== "all" && `Block: ${filters.block}`, filters.floor !== "all" && `Floor: ${filters.floor === "none" ? "Not set" : formatFloor(Number(filters.floor))}`, filters.status !== "all" && `Status: ${OCCUPANCY_LABEL[filters.status as OccupancyStatus]}`, search && `Room search: ${search}`].filter(Boolean).join("; ");

  async function download(format: "pdf" | "xlsx") {
    setExporting(format);
    setExportError(null);
    try {
      // The complete filtered data, fetched fresh so it matches the database right now.
      const full = await fetchAll<OccupancyReportResponse>("/api/warden/reports/occupancy", params);
      const meta: ExportMeta = {
        title: "Occupancy Report",
        generatedAt: new Date(full.generatedAt),
        filters: filterText,
        note: full.truncated ? `Only the first ${full.rooms.length} of ${full.total} rooms are included.` : undefined,
      };
      const t = full.summary;
      const sections: Section[] = [
        { heading: "Summary", head: ["Hostel Blocks", "Rooms", "Bed Capacity", "Occupied Beds", "Available Beds", "Occupancy %"], body: [[t.blocks, t.rooms, t.capacity, t.occupied, t.available, fmtPct(t.pct)]] },
        { heading: "Block-wise", head: ["Hostel Block", "Total Rooms", "Bed Capacity", "Occupied Beds", "Available Beds", "Occupancy %"], body: [...full.blocks.map((b) => [b.name, b.rooms, b.capacity, b.occupied, b.available, fmtPct(b.pct)]), ["Total", t.rooms, t.capacity, t.occupied, t.available, fmtPct(t.pct)]] },
        { heading: "Rooms", head: ["Room Number", "Hostel Block", "Floor", "Capacity", "Occupied", "Available", "Status"], body: full.rooms.map((r) => [r.roomNumber, r.block, floorLabel(r.floor), r.capacity, r.occupied, r.available, OCCUPANCY_LABEL[r.status]]) },
      ];
      if (format === "pdf") await exportPdf("occupancy-report", meta, sections);
      else await exportExcel("occupancy-report", meta, sections);
    } catch (err) {
      setExportError(err instanceof Error ? err.message : "Unable to export. Please try again.");
    } finally {
      setExporting(null);
    }
  }

  const detail = block ? data.blockFloors.filter((f) => f.block === block) : [];
  const detailBlock = block ? blocks.find((b) => b.name === block) : null;

  return (
    <DashboardReveal className="flex w-full flex-col gap-4 pt-4 xl:pt-5">
      <ReportHeader title="Occupancy Report" subtitle="Bed capacity and occupancy across hostel blocks and rooms." at={data.generatedAt} refreshing={!ready} onRefresh={reload} onExport={download} exporting={exporting} disabled={summary.rooms === 0} />
      {error && <LoadError message={error} onRetry={reload} />}
      {exportError && <LoadError message={exportError} onRetry={() => setExportError(null)} />}

      <DashboardCard title="Filters" className="sa-dashboard-card sa-dashboard-card--pearl" bodyClassName="flex flex-col gap-2.5 px-[15px] py-4 sm:px-[19px]">
        <div className="grid grid-cols-2 gap-2.5 md:grid-cols-3 xl:grid-cols-[1fr_repeat(3,minmax(0,12rem))_auto]">
          <label className="relative col-span-2 block md:col-span-3 xl:col-span-1">
            <span className="sr-only">Search rooms</span>
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-heading/40" />
            <input type="search" value={filters.query} maxLength={30} onChange={(e) => set({ query: e.target.value })} placeholder="Search by room number" className={`${FIELD} pl-9`} />
          </label>
          <Select aria-label="Hostel block" value={filters.block} onChange={(e) => set({ block: e.target.value })} className={FIELD}>
            <option value="all">All Blocks</option>
            {data.options.blocks.map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </Select>
          <Select aria-label="Floor" value={filters.floor} onChange={(e) => set({ floor: e.target.value })} className={FIELD}>
            <option value="all">All Floors</option>
            {data.options.floors.map((f) => (
              <option key={f} value={f}>
                {formatFloor(f)}
              </option>
            ))}
            {data.options.hasUnsetFloor && <option value="none">Floor not set</option>}
          </Select>
          <Select aria-label="Occupancy status" value={filters.status} onChange={(e) => set({ status: e.target.value })} className={FIELD}>
            <option value="all">All Occupancy</option>
            {(Object.keys(OCCUPANCY_LABEL) as OccupancyStatus[]).map((s) => (
              <option key={s} value={s}>
                {OCCUPANCY_LABEL[s]}
              </option>
            ))}
          </Select>
          <button type="button" className={GLASS} disabled={!active} onClick={() => { setFilters(NONE); setSearch(""); setPage(1); }}>
            <RotateCcw className="h-3.5 w-3.5" />
            Reset
          </button>
        </div>
        {data.filtersActive && (
          <p className="text-[12px] font-medium text-heading/60">
            Filtered view. Whole hostel: {overall.occupied} of {overall.capacity} beds occupied ({fmtPct(overall.pct)}) in {overall.rooms} rooms.
          </p>
        )}
        {data.dataQuality.overCapacityStudents > 0 && (
          <p className="text-[12px] font-medium text-amber-800">
            {data.dataQuality.overCapacityStudents} student(s) are assigned to rooms already at capacity and are not counted as occupying a bed.
          </p>
        )}
        {data.dataQuality.studentsWithoutRoomRecord > 0 && (
          <p className="text-[12px] font-medium text-amber-800">
            {data.dataQuality.studentsWithoutRoomRecord} student(s) have a room number with no matching room record and are not counted.
          </p>
        )}
      </DashboardCard>

      {summary.rooms === 0 ? (
        <DashboardCard className="sa-dashboard-card sa-dashboard-card--pearl" bodyClassName="px-4">
          <EmptyNote>{overall.rooms === 0 ? "No rooms have been created yet." : "No rooms match your filters. Reset the filters to see the full report."}</EmptyNote>
        </DashboardCard>
      ) : (
        <div data-reveal-group aria-live="polite" className={cn("flex flex-col gap-4", !ready && "opacity-60 transition-opacity")}>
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
                <tbody data-rows>
                  {blocks.map((b) => (
                    <tr key={b.name} className="border-t border-slate-200/70">
                      <th scope="row" className="px-3 py-2.5 text-left">
                        <button type="button" className="font-semibold text-primary hover:underline" onClick={() => setBlock(b.name)} aria-label={`View details for ${b.name}`}>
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
                    <td className="px-3 tabular-nums">{summary.rooms}</td>
                    <td className="px-3 tabular-nums">{summary.capacity}</td>
                    <td className="px-3 tabular-nums">{summary.occupied}</td>
                    <td className="px-3 tabular-nums">{summary.available}</td>
                    <td className="px-3 tabular-nums">{fmtPct(summary.pct)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </DashboardCard>

          <div data-reveal-group className="grid grid-cols-1 gap-4 xl:grid-cols-3">
            <DashboardCard title="Occupancy by Block" subtitle="Occupancy percentage" className="sa-dashboard-card sa-dashboard-card--pearl" bodyClassName="px-[15px] py-4">
              <BarChart label="Occupancy percentage by block" max={100} data={blocks.map((b) => ({ label: b.name, value: b.pct, note: fmtPct(b.pct) }))} />
            </DashboardCard>
            <DashboardCard title="Occupied vs Available Beds" className="sa-dashboard-card sa-dashboard-card--pearl" bodyClassName="px-[15px] py-4">
              <DonutChart
                label="Occupied and available beds"
                centre={fmtPct(summary.pct)}
                caption="occupied"
                slices={[
                  { label: "Occupied beds", value: summary.occupied, tone: "stroke-primary", dot: "bg-primary" },
                  { label: "Available beds", value: summary.available, tone: "stroke-primary/25", dot: "bg-primary/25" },
                ]}
              />
            </DashboardCard>
            <DashboardCard title="Room Occupancy Distribution" className="sa-dashboard-card sa-dashboard-card--pearl" bodyClassName="px-[15px] py-4">
              <DonutChart
                label="Rooms by occupancy status"
                centre={String(summary.rooms)}
                caption="rooms"
                slices={[
                  { label: OCCUPANCY_LABEL.full, value: statuses.full, tone: "stroke-primary", dot: "bg-primary" },
                  { label: OCCUPANCY_LABEL.partial, value: statuses.partial, tone: "stroke-amber-400", dot: "bg-amber-400" },
                  { label: OCCUPANCY_LABEL.vacant, value: statuses.vacant, tone: "stroke-slate-300", dot: "bg-slate-300" },
                ]}
              />
            </DashboardCard>
          </div>

          <DashboardCard title="Room-wise Occupancy" subtitle={`Showing ${data.total} rooms`} icon={<DoorClosed className="h-[18px] w-[18px]" />} className="sa-dashboard-card sa-dashboard-card--pearl" bodyClassName="flex flex-col gap-4 px-[15px] py-4 sm:px-[19px]">
            <DashboardSwap id={`${data.page}|${JSON.stringify({ ...filters, query: search })}`} ready={ready}>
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
                <tbody data-rows>
                  {rooms.map((r) => (
                    <tr key={r.id} className="border-t border-slate-200/70">
                      <th scope="row" className="px-3 py-2.5 text-left font-semibold text-heading">
                        {r.roomNumber}
                      </th>
                      <td className="px-3">{r.block}</td>
                      <td className="px-3">{floorLabel(r.floor)}</td>
                      <td className="px-3 tabular-nums">{r.capacity}</td>
                      <td className="px-3 tabular-nums">{r.occupied}</td>
                      <td className="px-3 tabular-nums">{r.available}</td>
                      <td className="px-3">
                        <StatusPill status={r.status} />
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
            <ul data-rows className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 md:hidden">
              {rooms.map((r) => (
                <li key={r.id} className="sa-student-action-btn flex flex-col gap-2 rounded-2xl border border-slate-200/80 bg-white/80 p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[14px] font-semibold text-heading">{r.roomNumber}</span>
                    <StatusPill status={r.status} />
                  </div>
                  <p className="text-[12px] font-medium text-heading/60">
                    {r.block}, {floorLabel(r.floor)}
                  </p>
                  <p className="text-[12px] font-medium text-heading/70">
                    Capacity {r.capacity}, occupied {r.occupied}, available {r.available}
                  </p>
                  <button type="button" className={GLASS} onClick={() => setRoom(r)} aria-label={`View room ${r.roomNumber}`}>
                    <Eye className="h-3.5 w-3.5" />
                    View
                  </button>
                </li>
              ))}
            </ul>
            </DashboardSwap>
            <Pager page={data.page} pages={data.totalPages} onPage={setPage} />
          </DashboardCard>
        </div>
      )}

      {block && detailBlock && (
        <Modal title={block} description="Floor-wise occupancy" icon={<Building2 className="h-[18px] w-[18px]" />} onClose={() => setBlock(null)}>
          <p className="text-[12.5px] font-medium text-heading/70">
            {detailBlock.rooms} rooms, {detailBlock.capacity} beds, {detailBlock.occupied} occupied, {detailBlock.available} available ({fmtPct(detailBlock.pct)}).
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
                <tr key={String(f.floor)} className="border-t border-slate-200/70">
                  <th scope="row" className="py-2 pr-2 text-left">
                    {floorLabel(f.floor)}
                  </th>
                  <td className="tabular-nums">{f.rooms}</td>
                  <td className="tabular-nums">{f.capacity}</td>
                  <td className="tabular-nums">{f.occupied}</td>
                  <td className="font-semibold tabular-nums">{fmtPct(f.pct)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {data.filtersActive && <p className="mt-2 text-[11.5px] font-medium text-heading/50">Based on the current filters.</p>}
          <button type="button" data-autofocus className={`${GLASS} mt-4 w-full`} onClick={() => setBlock(null)}>
            Close
          </button>
        </Modal>
      )}

      {room && (
        <Modal title={`Room ${room.roomNumber}`} description="Room occupancy" icon={<DoorClosed className="h-[18px] w-[18px]" />} onClose={() => setRoom(null)}>
          <div className="flex flex-col gap-3">
            <StatusPill status={room.status} />
            <dl className="grid grid-cols-2 gap-2">
              {[
                ["Hostel Block", room.block],
                ["Floor", floorLabel(room.floor)],
                ["Capacity", room.capacity],
                ["Occupied Beds", room.occupied],
                ["Available Beds", room.available],
                ["Occupancy", room.capacity > 0 ? fmtPct((room.occupied / room.capacity) * 100) : "0.0%"],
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
    </DashboardReveal>
  );
}
