// app/api/super-admin/reports/route.ts
//
// GET /api/super-admin/reports — data behind the Super Admin "Generate
// Report" page. Read-only; Super Admin only (401 anonymous, 403 other roles),
// checked on the server with the same requireSuperAdmin() guard as the other
// Super Admin routes. Never returns passwords or any authentication data.
//
//   ?type=options                         → { blocks, departments, years } for the filter dropdowns
//   ?type=attendance|students|hostel-rooms|wardens|overall
//     &dateFrom=YYYY-MM-DD &dateTo=YYYY-MM-DD &block= &department= &year= &status= &search= &page= &all=1
//                                         → ReportResponse (see lib/super-admin-reports.ts)
//   all=1 (export mode) returns every filtered row in one response instead of one page
//
// All figures are calculated from MongoDB on every request by
// lib/super-admin-report-data.ts, which reuses the existing models and the
// shared attendance / room / student helpers.
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { connectToDatabase } from "@/lib/mongodb";
import { requireSuperAdmin } from "@/lib/require-super-admin";
import { buildReport, loadReportOptions, type ReportQuery } from "@/lib/super-admin-report-data";
import { STATUS_OPTIONS, type ReportCategoryId } from "@/lib/super-admin-reports";

export const dynamic = "force-dynamic";

const text = (max: number) => z.string().trim().max(max, "Filter value is too long");

const isRealDate = (value: string) => {
  const [y, m, d] = value.split("-").map(Number);
  const date = new Date(Date.UTC(y ?? 0, (m ?? 1) - 1, d ?? 1));
  return date.getUTCFullYear() === y && date.getUTCMonth() === (m ?? 1) - 1 && date.getUTCDate() === d;
};
const dateField = (label: string) =>
  z
    .union([z.literal(""), z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, `${label} is not a valid date.`)])
    .refine((v) => v === "" || isRealDate(v), `${label} is not a valid date.`)
    .default("");

const querySchema = z
  .object({
    type: z.enum(["attendance", "students", "hostel-rooms", "wardens", "overall"]),
    dateFrom: dateField("From Date"),
    dateTo: dateField("To Date"),
    block: text(60).default("all"),
    department: text(80).default("all"),
    year: text(40).default("all"),
    status: text(20).default("all"),
    search: text(80).default(""),
    all: z.enum(["1", "true"]).optional(),
    page: z.coerce.number().int().min(1).max(100000).default(1),
  })
  .refine((q) => !q.dateFrom || !q.dateTo || q.dateFrom <= q.dateTo, {
    message: "The From Date must be on or before the To Date.",
    path: ["dateFrom"],
  });

export async function GET(request: NextRequest) {
  try {
    const denied = requireSuperAdmin(request);
    if (denied) return denied;

    const params = request.nextUrl.searchParams;

    if (params.get("type") === "options") {
      await connectToDatabase();
      return NextResponse.json(await loadReportOptions(), { status: 200 });
    }

    const parsed = querySchema.safeParse({
      type: params.get("type") ?? undefined,
      dateFrom: params.get("dateFrom") ?? undefined,
      dateTo: params.get("dateTo") ?? undefined,
      block: params.get("block") || undefined,
      department: params.get("department") || undefined,
      year: params.get("year") || undefined,
      status: params.get("status") || undefined,
      search: params.get("search") || undefined,
      all: params.get("all") || undefined,
      page: params.get("page") ?? undefined,
    });
    if (!parsed.success) {
      return NextResponse.json(
        { message: parsed.error.issues[0]?.message ?? "Invalid report request." },
        { status: 400 }
      );
    }
    const { type, all, ...query } = parsed.data;

    // The status filter's allowed values depend on the report.
    const allowed = STATUS_OPTIONS[type as ReportCategoryId];
    if (query.status !== "all" && !allowed?.some((o) => o.value === query.status)) {
      return NextResponse.json({ message: "Invalid status filter for this report." }, { status: 400 });
    }

    await connectToDatabase();
    return NextResponse.json(await buildReport(type, { ...query, all: Boolean(all) } as ReportQuery), { status: 200 });
  } catch (error) {
    console.error("Generate report error:", error);
    return NextResponse.json(
      { message: "Something went wrong. Please try again." },
      { status: 500 }
    );
  }
}
