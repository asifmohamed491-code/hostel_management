// GET /api/warden/rooms?page=&limit=&query=&block=&status= — the Warden's
// "All Rooms" directory (same data as the Super Admin's, read-only).
import { NextRequest, NextResponse } from "next/server";

import { connectToDatabase } from "@/lib/mongodb";
import { requireStaff } from "@/lib/require-role";
import { loadRoomDirectory } from "@/lib/rooms-server";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const denied = requireStaff(request);
    if (denied) return denied;
    await connectToDatabase();
    return NextResponse.json(await loadRoomDirectory(request.nextUrl.searchParams));
  } catch (error) {
    console.error("Warden rooms error:", error);
    return NextResponse.json({ message: "Something went wrong. Please try again." }, { status: 500 });
  }
}
