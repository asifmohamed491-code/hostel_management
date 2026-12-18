// app/api/super-admin/rooms/[id]/students/route.ts
//   GET /api/super-admin/rooms/:id/students — the students assigned to ONE room
// A student is assigned when User.roomNumber equals the room's number (the
// same rule the dashboard stats use). Only name, register number, department,
// year and room are returned — never the password/hash or any auth data.
// Super Admin only.
import { NextRequest, NextResponse } from "next/server";

import { connectToDatabase } from "@/lib/mongodb";
import { loadRoomWithStudents } from "@/lib/rooms-server";
import { requireSuperAdmin } from "@/lib/require-super-admin";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(request: NextRequest, context: RouteContext) {
  try {
    const denied = requireSuperAdmin(request);
    if (denied) return denied;

    const { id } = await context.params;
    await connectToDatabase();
    const result = await loadRoomWithStudents(id);
    if ("error" in result) return NextResponse.json({ message: result.error }, { status: result.status });
    return NextResponse.json(result.body, { status: 200 });
  } catch (error) {
    console.error("List room students error:", error);
    return NextResponse.json(
      { message: "Something went wrong. Please try again." },
      { status: 500 }
    );
  }
}
