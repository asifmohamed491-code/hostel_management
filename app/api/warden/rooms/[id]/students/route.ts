// GET /api/warden/rooms/:id/students — one room and the students in it.
import { NextRequest, NextResponse } from "next/server";

import { connectToDatabase } from "@/lib/mongodb";
import { requireStaff } from "@/lib/require-role";
import { loadRoomWithStudents } from "@/lib/rooms-server";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const denied = requireStaff(request);
    if (denied) return denied;
    const { id } = await context.params;
    await connectToDatabase();
    const result = await loadRoomWithStudents(id);
    if ("error" in result) return NextResponse.json({ message: result.error }, { status: result.status });
    return NextResponse.json(result.body);
  } catch (error) {
    console.error("Warden room students error:", error);
    return NextResponse.json({ message: "Something went wrong. Please try again." }, { status: 500 });
  }
}
