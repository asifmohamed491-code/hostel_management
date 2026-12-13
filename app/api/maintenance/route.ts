// Warden maintenance APIs: GLOBAL data, every block, every Warden.
//   GET  /api/maintenance?view=open|history&page&limit&query&category&block&priority&status&sort&from&to
//   POST /api/maintenance — a Warden creates a request for any block or Hostel-wide
import { NextRequest } from "next/server";

import { HOSTEL_WIDE, FINAL_STATUSES, OPEN_STATUSES } from "@/lib/maintenance";
import { listBlockNames } from "@/lib/hostel-block-data";
import { MaintError, createRequest, maintFailure, maintResponse, readJson, requireRole, toRequest } from "@/lib/maintenance-server";
import { escapeRegex, listQuerySchema, wardenCreateSchema } from "@/lib/maintenance-validation";
import { MaintenanceRequest } from "@/models/MaintenanceRequest";

export const dynamic = "force-dynamic";

const dayStart = (d: string) => new Date(`${d}T00:00:00+05:30`); // hostel time (IST)
const dayEnd = (d: string) => new Date(`${d}T23:59:59.999+05:30`);

export async function GET(request: NextRequest) {
  try {
    await requireRole(request, "warden"); // any Warden, any block
    const q = listQuerySchema.parse(Object.fromEntries(request.nextUrl.searchParams));
    const set = q.view === "open" ? OPEN_STATUSES : FINAL_STATUSES;

    const filter: Record<string, unknown> = { status: q.status && set.includes(q.status) ? q.status : q.status ? { $in: [] } : { $in: set } };
    if (q.category) filter.category = q.category;
    if (q.block) filter.block = q.block;
    if (q.priority) filter.priority = q.priority;
    if (q.query) {
      const needle = new RegExp(escapeRegex(q.query), "i");
      filter.$or = ["requestId", "title", "creatorName", "creatorRegisterNumber", "room"].map((f) => ({ [f]: needle }));
    }
    if (q.view === "history" && (q.from || q.to)) {
      filter.completedAt = { ...(q.from ? { $gte: dayStart(q.from) } : {}), ...(q.to ? { $lte: dayEnd(q.to) } : {}) };
    }

    const sortKey = q.view === "open" ? "createdAt" : "completedAt";
    const [matching, grouped, urgent] = await Promise.all([
      MaintenanceRequest.countDocuments(filter),
      MaintenanceRequest.aggregate<{ _id: string; n: number }>([{ $match: { status: { $in: set } } }, { $group: { _id: "$status", n: { $sum: 1 } } }]),
      q.view === "open" ? MaintenanceRequest.countDocuments({ status: { $in: set }, priority: "urgent" }) : Promise.resolve(0),
    ]);
    const totalPages = Math.max(1, Math.ceil(matching / q.limit));
    const page = Math.min(q.page, totalPages);
    const docs = await MaintenanceRequest.find(filter)
      .sort({ [sortKey]: q.view === "open" && q.sort === "oldest" ? 1 : -1, _id: -1 })
      .skip((page - 1) * q.limit)
      .limit(q.limit)
      .lean();

    const by = (s: string) => grouped.find((g) => g._id === s)?.n ?? 0;
    return maintResponse({
      requests: docs.map(toRequest),
      total: matching,
      page,
      limit: q.limit,
      totalPages,
      // Counts for the whole view (not narrowed by the search or filters).
      summary: { total: grouped.reduce((n, g) => n + g.n, 0), submitted: by("submitted"), in_progress: by("in_progress"), resolved: by("resolved"), rejected: by("rejected"), cancelled: by("cancelled"), urgent },
    });
  } catch (error) {
    return maintFailure(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const actor = await requireRole(request, "warden");
    const input = await readJson(request, wardenCreateSchema);
    if (input.block !== HOSTEL_WIDE && !(await listBlockNames()).includes(input.block)) {
      throw new MaintError("Select an existing hostel block or Hostel-wide.", 400, "block");
    }
    const { doc, duplicate } = await createRequest(actor, { ...input, room: input.room || null });
    return maintResponse({ request: toRequest(doc) }, duplicate ? 200 : 201);
  } catch (error) {
    return maintFailure(error);
  }
}
