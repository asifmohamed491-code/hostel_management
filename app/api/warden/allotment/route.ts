// app/api/warden/allotment/route.ts
//   GET  /api/warden/allotment?query=&allocation=unallocated|allocated|all&block=
//        — students to allot (max 100) with their current room, plus counts
//   POST /api/warden/allotment { studentId, roomNumber | null }
//        — allot / move a student to a room with a free bed, or vacate their room
// Warden and Super Admin. Room capacity is checked on the server (lib/rooms-server.ts).
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { getAuthPayload } from "@/lib/auth";
import { escapeRegex } from "@/lib/hostel-block-data";
import { connectToDatabase } from "@/lib/mongodb";
import { requireStaff } from "@/lib/require-role";
import { allotRoom } from "@/lib/rooms-server";
import { Notification } from "@/models/Notification";
import { User } from "@/models/User";

export const dynamic = "force-dynamic";

const HAS_ROOM = { roomNumber: { $exists: true, $nin: ["", null] } };
const NO_ROOM = { $or: [{ roomNumber: { $exists: false } }, { roomNumber: "" }, { roomNumber: null }] };

const querySchema = z.object({
  query: z.string().trim().max(80).default(""),
  allocation: z.enum(["all", "allocated", "unallocated"]).default("unallocated"),
  block: z.string().trim().max(60).default("all"),
});

const bodySchema = z.object({
  studentId: z.string().trim().min(1, "Choose a student."),
  roomNumber: z.string().trim().min(1).max(30).nullable(),
});

export async function GET(request: NextRequest) {
  try {
    const denied = requireStaff(request);
    if (denied) return denied;

    const params = request.nextUrl.searchParams;
    const parsed = querySchema.safeParse({
      query: params.get("query") ?? undefined,
      allocation: params.get("allocation") ?? undefined,
      block: params.get("block") ?? undefined,
    });
    if (!parsed.success) return NextResponse.json({ message: "Invalid filters." }, { status: 400 });
    const { query, allocation, block } = parsed.data;

    await connectToDatabase();

    const and: Record<string, unknown>[] = [{ role: "student" }];
    if (query) {
      const pattern = new RegExp(escapeRegex(query), "i");
      and.push({ $or: [{ fullName: pattern }, { registerNumber: pattern }, { email: pattern }, { roomNumber: pattern }] });
    }
    if (allocation === "allocated") and.push(HAS_ROOM);
    if (allocation === "unallocated") and.push(NO_ROOM);
    if (block !== "all") and.push({ hostelBlock: block });

    const [students, total, allocated] = await Promise.all([
      User.find({ $and: and })
        .select("fullName registerNumber department year hostelBlock roomNumber")
        .sort({ fullName: 1, _id: 1 })
        .limit(100)
        .lean(),
      User.countDocuments({ role: "student" }),
      User.countDocuments({ role: "student", ...HAS_ROOM }),
    ]);

    return NextResponse.json({
      students: students.map((s) => ({
        id: s._id.toString(),
        fullName: s.fullName,
        registerNumber: s.registerNumber?.trim() || null,
        department: s.department?.trim() || null,
        year: s.year?.trim() || null,
        hostelBlock: s.hostelBlock?.trim() || null,
        roomNumber: s.roomNumber?.trim() || null,
      })),
      counts: { total, allocated, unallocated: total - allocated },
    });
  } catch (error) {
    console.error("Allotment list error:", error);
    return NextResponse.json({ message: "Something went wrong. Please try again." }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const denied = requireStaff(request);
    if (denied) return denied;

    const parsed = bodySchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json({ message: parsed.error.issues[0]?.message ?? "Invalid request." }, { status: 400 });
    }

    await connectToDatabase();
    const result = await allotRoom(parsed.data.studentId, parsed.data.roomNumber);
    if (!result.ok) return NextResponse.json({ message: result.message }, { status: result.status });

    // Let the student know; a failed notification never undoes the allotment.
    const actor = getAuthPayload(request);
    await Notification.create({
      recipient: result.student.id,
      title: result.student.roomNumber ? "Room Allotted" : "Room Vacated",
      message: result.student.roomNumber
        ? `You have been allotted room ${result.student.roomNumber}${result.student.hostelBlock ? ` in ${result.student.hostelBlock}` : ""}.`
        : "You have been removed from your hostel room. Please contact your warden.",
      href: "/dashboard/student/room",
    }).catch((err) => console.warn("Allotment notification failed:", err, actor?.userId));

    return NextResponse.json({ message: result.message, student: result.student });
  } catch (error) {
    console.error("Allotment error:", error);
    return NextResponse.json({ message: "Something went wrong. Please try again." }, { status: 500 });
  }
}
