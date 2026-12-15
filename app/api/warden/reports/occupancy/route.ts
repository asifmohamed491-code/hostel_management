// GET /api/warden/reports/occupancy — Occupancy Report data (any Warden, every block).
// Nothing is stored: occupancy is calculated from the existing collections on every call.
//   capacity  = Room.capacity
//   occupied  = students (User.role "student") whose roomNumber equals the room's number,
//               the same rule as the Super Admin Rooms page and the Student My Room page.
//               Capped at the capacity, so occupied never exceeds capacity; extra students are
//               reported under dataQuality.overCapacityStudents.
// Filters (block, floor, room search, status) apply to rooms; the summary, block table, charts
// and the room list all come from the same pipeline, so they always agree.
import { NextRequest } from "next/server";
import type { PipelineStage } from "mongoose";

import { EXPORT_LIMIT, escapeRegex, occupancyQuerySchema, parseQuery, reportFailure, reportResponse, requireWarden } from "@/lib/reports-server";
import { safePct, type OccupancyBlock, type OccupancyReportResponse, type OccupancyRoom, type OccupancyStatus, type OccupancyTotals } from "@/lib/reports";
import { Room } from "@/models/Room";
import { User } from "@/models/User";

export const dynamic = "force-dynamic";

type Q = ReturnType<typeof occupancyQuerySchema.parse>;

function totals(t: { rooms?: number; capacity?: number; occupied?: number; blocks?: number } | undefined): OccupancyTotals {
  const capacity = t?.capacity ?? 0;
  const occupied = t?.occupied ?? 0;
  return { blocks: t?.blocks ?? 0, rooms: t?.rooms ?? 0, capacity, occupied, available: capacity - occupied, pct: safePct(occupied, capacity) };
}

const group = (g: { rooms: number; capacity: number; occupied: number }): Omit<OccupancyBlock, "name"> => ({
  rooms: g.rooms,
  capacity: g.capacity,
  occupied: g.occupied,
  available: g.capacity - g.occupied,
  pct: safePct(g.occupied, g.capacity),
});

async function run(q: Pick<Q, "block" | "floor" | "query" | "status">, paging: { skip: number; limit: number } | null) {
  const match: Record<string, unknown> = {};
  if (q.block) match.hostelBlock = q.block;
  if (q.floor === "none") match.floor = { $in: [null] }; // not set
  else if (typeof q.floor === "number") match.floor = q.floor;
  if (q.query) match.roomNumber = { $regex: escapeRegex(q.query), $options: "i" };

  const sum = { rooms: { $sum: 1 }, capacity: { $sum: "$capacity" }, occupied: { $sum: "$occupied" } };
  const pipeline: PipelineStage[] = [
    { $match: match },
    // Students per room; with an index on users.roomNumber this is an indexed join.
    { $lookup: { from: "users", localField: "roomNumber", foreignField: "roomNumber", pipeline: [{ $match: { role: "student" } }, { $count: "n" }], as: "occ" } },
    { $addFields: { capacity: { $max: [0, { $ifNull: ["$capacity", 0] }] }, students: { $ifNull: [{ $arrayElemAt: ["$occ.n", 0] }, 0] } } },
    { $addFields: { occupied: { $min: ["$students", "$capacity"] }, over: { $max: [0, { $subtract: ["$students", "$capacity"] }] } } },
    { $addFields: { status: { $switch: { branches: [{ case: { $lte: ["$occupied", 0] }, then: "vacant" }, { case: { $gte: ["$occupied", "$capacity"] }, then: "full" }], default: "partial" } } } },
    ...(q.status ? [{ $match: { status: q.status } }] : []),
    {
      $facet: {
        totals: [{ $group: { _id: null, ...sum, over: { $sum: "$over" }, blocks: { $addToSet: "$hostelBlock" } } }],
        byBlock: [{ $group: { _id: "$hostelBlock", ...sum } }, { $sort: { _id: 1 } }],
        byFloor: [{ $group: { _id: { block: "$hostelBlock", floor: { $ifNull: ["$floor", null] } }, ...sum } }, { $sort: { "_id.block": 1, "_id.floor": 1 } }],
        statuses: [{ $group: { _id: "$status", n: { $sum: 1 } } }],
        // Only the requested page of rooms leaves the database (omitted when just totals are needed).
        ...(paging
          ? { page: [{ $sort: { hostelBlock: 1, roomNumber: 1 } }, { $skip: paging.skip }, { $limit: paging.limit }, { $project: { roomNumber: 1, hostelBlock: 1, floor: 1, capacity: 1, occupied: 1, status: 1 } }] }
          : {}),
      },
    },
  ];

  const [out] = await Room.aggregate(pipeline).collation({ locale: "en", numericOrdering: true });
  const t = out.totals[0] as { rooms: number; capacity: number; occupied: number; over: number; blocks: string[] } | undefined;
  const counts: Record<OccupancyStatus, number> = { full: 0, partial: 0, vacant: 0 };
  for (const s of out.statuses as { _id: OccupancyStatus; n: number }[]) counts[s._id] = s.n;

  return {
    summary: totals(t ? { ...t, blocks: t.blocks.length } : undefined),
    overCapacity: t?.over ?? 0,
    blocks: (out.byBlock as { _id: string; rooms: number; capacity: number; occupied: number }[]).map((b) => ({ name: b._id, ...group(b) })),
    blockFloors: (out.byFloor as { _id: { block: string; floor: number | null }; rooms: number; capacity: number; occupied: number }[]).map((f) => ({ name: f._id.block, block: f._id.block, floor: f._id.floor, ...group(f) })),
    statuses: counts,
    rooms: ((out.page ?? []) as { _id: unknown; roomNumber: string; hostelBlock: string; floor?: number | null; capacity: number; occupied: number; status: OccupancyStatus }[]).map(
      (r): OccupancyRoom => ({
        id: String(r._id),
        roomNumber: r.roomNumber,
        block: r.hostelBlock,
        floor: typeof r.floor === "number" ? r.floor : null,
        capacity: r.capacity,
        occupied: r.occupied,
        available: r.capacity - r.occupied,
        status: r.status,
      })
    ),
  };
}

export async function GET(request: NextRequest) {
  try {
    await requireWarden(request);
    const q = parseQuery(occupancyQuerySchema, request);
    const filtersActive = Boolean(q.block || q.floor !== undefined || q.query || q.status);
    const all = Boolean(q.all);
    const limit = all ? EXPORT_LIMIT : q.limit;

    // Count first so an out-of-range page is clamped to the last page.
    const [filtered, overall, blocks, floors, unsetFloor, noRecord] = await Promise.all([
      run(q, null),
      filtersActive ? run({ query: "" }, null) : Promise.resolve(null),
      Room.distinct("hostelBlock"),
      Room.distinct("floor"),
      Room.exists({ floor: { $in: [null] } }),
      User.aggregate<{ n: number }>([
        { $match: { role: "student", roomNumber: { $exists: true, $nin: ["", null] } } },
        { $lookup: { from: "rooms", localField: "roomNumber", foreignField: "roomNumber", pipeline: [{ $limit: 1 }, { $project: { _id: 1 } }], as: "r" } },
        { $match: { r: { $size: 0 } } },
        { $count: "n" },
      ]),
    ]);
    const base = overall ?? filtered;
    const totalPages = all ? 1 : Math.max(1, Math.ceil(filtered.summary.rooms / limit));
    const page = all ? 1 : Math.min(q.page, totalPages);
    const paged = await run(q, { skip: (page - 1) * limit, limit });

    const body: OccupancyReportResponse = {
      summary: filtered.summary,
      overall: base.summary,
      filtersActive,
      blocks: filtered.blocks,
      blockFloors: filtered.blockFloors,
      statuses: filtered.statuses,
      rooms: paged.rooms,
      page,
      limit,
      total: filtered.summary.rooms,
      totalPages,
      truncated: all && filtered.summary.rooms > EXPORT_LIMIT,
      options: {
        blocks: [...(blocks as string[])].sort((a, b) => a.localeCompare(b, undefined, { numeric: true })),
        floors: (floors as unknown[]).filter((f): f is number => typeof f === "number").sort((a, b) => a - b),
        hasUnsetFloor: Boolean(unsetFloor),
      },
      dataQuality: { overCapacityStudents: base.overCapacity, studentsWithoutRoomRecord: noRecord[0]?.n ?? 0 },
      generatedAt: new Date().toISOString(),
    };
    return reportResponse(body);
  } catch (error) {
    return reportFailure(error);
  }
}
