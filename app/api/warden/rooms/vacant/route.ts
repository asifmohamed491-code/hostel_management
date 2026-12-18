// GET /api/warden/rooms/vacant — every room with a free bed, plus per-block totals.
import { NextRequest, NextResponse } from "next/server";

import { connectToDatabase } from "@/lib/mongodb";
import { requireStaff } from "@/lib/require-role";
import { loadVacantRooms } from "@/lib/rooms-server";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const denied = requireStaff(request);
    if (denied) return denied;
    await connectToDatabase();
    return NextResponse.json(await loadVacantRooms());
  } catch (error) {
    console.error("Vacant rooms error:", error);
    return NextResponse.json({ message: "Something went wrong. Please try again." }, { status: 500 });
  }
}
