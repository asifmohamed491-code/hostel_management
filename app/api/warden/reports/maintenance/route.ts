// GET /api/warden/reports/maintenance — Maintenance Report data (any Warden, every block).
// Aggregates the existing `maintenancerequests` collection; nothing is copied or stored.
// Definitions (the same as the rest of the application):
//   open  = Submitted + In Progress
//   date range, trend and sort use the request's created (submitted) time, in hostel
//   time (Asia/Kolkata)
//   a request with no block is listed as "Not specified" so it stays in every total
import { NextRequest } from "next/server";

import { listBlockNames } from "@/lib/hostel-block-data";
import { HOSTEL_WIDE, MAINT_CATEGORIES } from "@/lib/maintenance";
import { toRequest } from "@/lib/maintenance-server";
import { NOT_SPECIFIED, type MaintBlockRow, type MaintenanceReportResponse } from "@/lib/reports";
import { EXPORT_LIMIT, ReportError, escapeRegex, maintenanceReportQuerySchema, parseQuery, reportFailure, reportResponse, requireWarden } from "@/lib/reports-server";
import { MaintenanceRequest } from "@/models/MaintenanceRequest";

export const dynamic = "force-dynamic";

const TZ = "Asia/Kolkata";
const MAX_MONTHS = 36;
const dayStart = (d: string) => new Date(`${d}T00:00:00+05:30`);
const dayEnd = (d: string) => new Date(`${d}T23:59:59.999+05:30`);

const nowKey = () => new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit" }).format(new Date()).slice(0, 7);
const shift = (key: string, months: number) => {
  const [y, m] = key.split("-").map(Number) as [number, number];
  const d = new Date(Date.UTC(y, m - 1 + months, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
};
const monthsBetween = (a: string, b: string) => {
  const [ay, am] = a.split("-").map(Number) as [number, number];
  const [by, bm] = b.split("-").map(Number) as [number, number];
  return (by - ay) * 12 + (bm - am);
};

const blockExpr = { $cond: [{ $or: [{ $eq: [{ $type: "$block" }, "missing"] }, { $eq: ["$block", null] }, { $eq: ["$block", ""] }] }, NOT_SPECIFIED, "$block"] };

export async function GET(request: NextRequest) {
  try {
    await requireWarden(request);
    const q = parseQuery(maintenanceReportQuerySchema, request);
    if (q.from && q.to && q.from > q.to) throw new ReportError("The start date must be on or before the end date.", 400);

    // Reporting period for the trend: the chosen range, else the last six months.
    const endKey = q.to ? q.to.slice(0, 7) : nowKey();
    const startKey = q.from ? q.from.slice(0, 7) : shift(endKey, -5);
    if (monthsBetween(startKey, endKey) < 0 || monthsBetween(startKey, endKey) + 1 > MAX_MONTHS) {
      throw new ReportError(`Choose a period of up to ${MAX_MONTHS} months.`, 400);
    }

    // Conditions are combined with $and, so search and block can both use $or safely.
    const parts: Record<string, unknown>[] = [];
    if (q.from || q.to) parts.push({ createdAt: { ...(q.from ? { $gte: dayStart(q.from) } : {}), ...(q.to ? { $lte: dayEnd(q.to) } : {}) } });
    if (q.category) parts.push({ category: q.category });
    if (q.priority) parts.push({ priority: q.priority });
    if (q.status) parts.push({ status: q.status });
    if (q.query) {
      const needle = { $regex: escapeRegex(q.query), $options: "i" };
      parts.push({ $or: [{ requestId: needle }, { title: needle }, { creatorName: needle }] });
    }
    const withoutBlock = parts.length ? { $and: parts } : {};
    const blockCond =
      q.block === NOT_SPECIFIED ? { $or: [{ block: { $exists: false } }, { block: null }, { block: "" }] } : q.block ? { block: q.block } : null;
    const full = blockCond ? { $and: [...parts, blockCond] } : withoutBlock;

    const all = Boolean(q.all);
    const limit = all ? EXPORT_LIMIT : q.limit;

    const [main, byBlock, total, blockNames] = await Promise.all([
      MaintenanceRequest.aggregate<{
        statuses: { _id: string; n: number }[];
        urgent: { n: number }[];
        categories: { _id: string; n: number }[];
        priorities: { _id: string; n: number }[];
        monthly: { _id: string; n: number }[];
      }>([
        { $match: full },
        {
          $facet: {
            statuses: [{ $group: { _id: "$status", n: { $sum: 1 } } }],
            urgent: [{ $match: { priority: "urgent" } }, { $count: "n" }],
            categories: [{ $group: { _id: "$category", n: { $sum: 1 } } }],
            priorities: [{ $group: { _id: "$priority", n: { $sum: 1 } } }],
            monthly: [{ $group: { _id: { $dateToString: { format: "%Y-%m", date: "$createdAt", timezone: TZ } }, n: { $sum: 1 } } }],
          },
        },
      ]),
      // Every filter except the block, so all blocks stay visible and selectable.
      MaintenanceRequest.aggregate<{ _id: { b: string; s: string }; n: number }>([
        { $match: withoutBlock },
        { $group: { _id: { b: blockExpr, s: "$status" }, n: { $sum: 1 } } },
      ]),
      MaintenanceRequest.countDocuments(full),
      Promise.all([MaintenanceRequest.distinct("block"), listBlockNames()]),
    ]);

    const f = main[0];
    if (!f) throw new ReportError("Something went wrong. Please try again.", 500);
    const n = (rows: { _id: string; n: number }[], key: string) => rows.find((r) => r._id === key)?.n ?? 0;
    const submitted = n(f.statuses, "submitted");
    const inProgress = n(f.statuses, "in_progress");
    const summary = { total, open: submitted + inProgress, submitted, in_progress: inProgress, resolved: n(f.statuses, "resolved"), rejected: n(f.statuses, "rejected"), cancelled: n(f.statuses, "cancelled"), urgent: f.urgent[0]?.n ?? 0 };

    const blockMap = new Map<string, MaintBlockRow>();
    for (const row of byBlock) {
      const r = blockMap.get(row._id.b) ?? { block: row._id.b, total: 0, submitted: 0, in_progress: 0, resolved: 0, rejected: 0, cancelled: 0 };
      r.total += row.n;
      const s = row._id.s;
      if (s === "submitted" || s === "in_progress" || s === "resolved" || s === "rejected" || s === "cancelled") r[s] += row.n;
      blockMap.set(row._id.b, r);
    }
    // Named blocks first, then Hostel-wide, then requests with no block.
    const rank = (b: string) => (b === NOT_SPECIFIED ? 2 : b === HOSTEL_WIDE ? 1 : 0);
    const blocks = [...blockMap.values()].sort((a, b) => rank(a.block) - rank(b.block) || a.block.localeCompare(b.block, undefined, { numeric: true }));
    const blockTotals = blocks.reduce((acc, b) => ({ total: acc.total + b.total, submitted: acc.submitted + b.submitted, in_progress: acc.in_progress + b.in_progress, resolved: acc.resolved + b.resolved, rejected: acc.rejected + b.rejected, cancelled: acc.cancelled + b.cancelled }), { total: 0, submitted: 0, in_progress: 0, resolved: 0, rejected: 0, cancelled: 0 });

    const supported = new Set<string>(MAINT_CATEGORIES);
    const monthMap = new Map(f.monthly.map((m) => [m._id, m.n]));
    const monthly = Array.from({ length: monthsBetween(startKey, endKey) + 1 }, (_, i) => {
      const month = shift(startKey, i);
      return { month, count: monthMap.get(month) ?? 0 };
    });

    const totalPages = all ? 1 : Math.max(1, Math.ceil(total / limit));
    const page = all ? 1 : Math.min(q.page, totalPages);
    const docs = await MaintenanceRequest.find(full)
      .sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean();

    const body: MaintenanceReportResponse = {
      summary,
      blocks,
      blockTotals,
      categories: MAINT_CATEGORIES.map((category) => ({ category, count: n(f.categories, category) })),
      uncategorised: f.categories.filter((c) => !supported.has(c._id)).reduce((s, c) => s + c.n, 0),
      priorities: { normal: n(f.priorities, "normal"), urgent: n(f.priorities, "urgent") },
      monthly,
      requests: docs.map(toRequest),
      page,
      limit,
      total,
      totalPages,
      truncated: all && total > EXPORT_LIMIT,
      options: { blocks: [...new Set([...(blockNames[0] as string[]).filter(Boolean), ...blockNames[1], HOSTEL_WIDE])].sort((a, b) => a.localeCompare(b, undefined, { numeric: true })) },
      period: { from: startKey, to: endKey },
      generatedAt: new Date().toISOString(),
    };
    return reportResponse(body);
  } catch (error) {
    return reportFailure(error);
  }
}
