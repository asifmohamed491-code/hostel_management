// GET /api/notifications/:id — one notification the signed-in user may see,
// for the full-message page (/dashboard/notifications/:id).
import { NextRequest, NextResponse } from "next/server";
import { isValidObjectId } from "mongoose";
import { connectToDatabase } from "@/lib/mongodb";
import { Notification } from "@/models/Notification";
import { verifyToken, AUTH_COOKIE_NAME } from "@/lib/jwt";
import { serializeNotification, visibleNotificationsFilter } from "@/lib/notifications";

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const token = request.cookies.get(AUTH_COOKIE_NAME)?.value;
  const payload = token ? verifyToken(token) : null;
  if (!payload) {
    return NextResponse.json({ message: "Not authenticated." }, { status: 401 });
  }

  const { id } = await params;
  if (!isValidObjectId(id)) {
    return NextResponse.json({ message: "Notification not found." }, { status: 404 });
  }

  try {
    await connectToDatabase();
    const { own } = await visibleNotificationsFilter(payload);
    const notification = await Notification.findOne({ ...own, _id: id }).lean();
    if (!notification) {
      return NextResponse.json({ message: "Notification not found." }, { status: 404 });
    }
    return NextResponse.json({ notification: serializeNotification(notification) });
  } catch (error) {
    console.error("Notification fetch error:", error);
    return NextResponse.json({ message: "Could not load this notification." }, { status: 500 });
  }
}
