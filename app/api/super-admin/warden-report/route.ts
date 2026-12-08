// app/api/super-admin/warden-report/route.ts
//
// GET /api/super-admin/warden-report — the data behind the Super Admin
// "Warden Report" page: one page of wardens (search + filters applied in
// MongoDB), the summary counts over ALL wardens, and the real hostel block
// names for the Hostel Block dropdown. Super Admin only (401 anonymous, 403
// other roles), checked on the server with the same requireSuperAdmin() guard
// as the other Super Admin report routes. Read-only; only whitelisted fields
// are selected, so the password hash and other account data are never returned.
//
// Why a dedicated route: the existing GET /api/wardens (Manage Wardens) only
// supports a text search and paging — it has no block / status filter, no
// summary counts and no block list. It is left untouched.
//
// Query params (all optional, validated): query (name or email), block,
// status (all|assigned|unassigned), page, limit (1–50).
//
// How a warden's assignment is represented: wardens are `User` documents with
// role "warden"; their block is the block NAME in `User.hostelBlock` (there is
// no warden reference on HostelBlock). The "Create Warden" API only accepts a
// block that exists. A warden counts as ASSIGNED when that name matches a
// block that currently exists (lib/hostel-block-data listBlockNames — the same
// definition used by the hostel blocks pages and the block dropdowns) and as
// UNASSIGNED otherwise: no block, blank, or a name that no longer matches any
// block. Each warden is exactly one User document, so nothing is counted twice.
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { connectToDatabase } from "@/lib/mongodb";
import { User } from "@/models/User";
import { requireSuperAdmin } from "@/lib/require-super-admin";
import { escapeRegex, listBlockNames } from "@/lib/hostel-block-data";
import type { WardenReportResponse, WardenReportRow } from "@/lib/super-admin-warden-report";

export const dynamic = "force-dynamic";

const querySchema = z.object({
  query: z.string().trim().max(80, "Search text is too long").default(""),
  block: z.string().trim().max(60, "Filter value is too long").default("all"),
  status: z.enum(["all", "assigned", "unassigned"]).default("all"),
  page: z.coerce.number().int().min(1).max(100000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(10),
});

export async function GET(request: NextRequest) {
  try {
    const denied = requireSuperAdmin(request);
    if (denied) return denied;

    const params = request.nextUrl.searchParams;
    const parsed = querySchema.safeParse({
      query: params.get("query") ?? undefined,
      block: params.get("block") || undefined,
      status: params.get("status") ?? undefined,
      page: params.get("page") ?? undefined,
      limit: params.get("limit") ?? undefined,
    });
    if (!parsed.success) {
      return NextResponse.json(
        { message: parsed.error.issues[0]?.message ?? "Invalid query parameters." },
        { status: 400 }
      );
    }
    const { query, block, status, limit } = parsed.data;

    await connectToDatabase();

    // Blocks that exist right now = what "assigned" is measured against.
    const validBlocks = await listBlockNames();
    const validSet = new Set(validBlocks);
    const ASSIGNED = { hostelBlock: { $in: validBlocks } };
    const UNASSIGNED = { hostelBlock: { $nin: validBlocks } }; // also matches a missing / empty field

    // Role is fixed server-side — never taken from the client.
    const and: Record<string, unknown>[] = [{ role: "warden" }];
    if (query) {
      // Escaped so user text is always matched literally (no regex injection / ReDoS).
      const pattern = new RegExp(escapeRegex(query), "i");
      and.push({ $or: [{ fullName: pattern }, { email: pattern }] });
    }
    if (block !== "all") and.push({ hostelBlock: block });
    if (status === "assigned") and.push(ASSIGNED);
    if (status === "unassigned") and.push(UNASSIGNED);
    const filter = { $and: and };

    const [total, totalAll, assignedAll, coveredBlocks] = await Promise.all([
      User.countDocuments(filter),
      User.countDocuments({ role: "warden" }),
      User.countDocuments({ role: "warden", ...ASSIGNED }),
      User.distinct("hostelBlock", { role: "warden", ...ASSIGNED }),
    ]);

    const totalPages = Math.max(1, Math.ceil(total / limit));
    const page = Math.min(parsed.data.page, totalPages); // never return an out-of-range (empty) page

    const docs = await User.find(filter)
      .select("fullName email phone hostelBlock")
      // Stable order (name, then _id as a tiebreaker) so pages never repeat or skip a warden.
      .sort({ fullName: 1, _id: 1 })
      .collation({ locale: "en", strength: 2 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean();

    const wardens: WardenReportRow[] = docs.map((doc) => {
      const stored = doc.hostelBlock ?? "";
      const assigned = stored !== "" && validSet.has(stored); // same rule as the ASSIGNED query above
      return {
        id: doc._id.toString(),
        fullName: doc.fullName,
        email: doc.email,
        phone: doc.phone?.trim() || null,
        hostelBlock: assigned ? stored : null,
        status: assigned ? "assigned" : "unassigned",
      };
    });

    const body: WardenReportResponse = {
      wardens,
      total,
      page,
      limit,
      totalPages,
      summary: {
        total: totalAll,
        assigned: assignedAll,
        unassigned: totalAll - assignedAll,
        blocksCovered: coveredBlocks.length,
      },
      filterOptions: { blocks: validBlocks },
    };
    return NextResponse.json(body, { status: 200 });
  } catch (error) {
    console.error("Warden report error:", error);
    return NextResponse.json({ message: "Something went wrong. Please try again." }, { status: 500 });
  }
}
