import { NextRequest, NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/mongodb";
import { Notification } from "@/models/Notification";
import { verifyToken, AUTH_COOKIE_NAME } from "@/lib/jwt";
import { serializeNotification, visibleNotificationsFilter } from "@/lib/notifications";

function getAuth(request: NextRequest) {
  const token = request.cookies.get(AUTH_COOKIE_NAME)?.value;
  return token ? verifyToken(token) : null;
}

export async function GET(request: NextRequest) {
  const payload = getAuth(request);
  if (!payload) {
    return NextResponse.json({ message: "Not authenticated." }, { status: 401 });
  }

  try {
    await connectToDatabase();
    const { own, muted } = await visibleNotificationsFilter(payload);

    let notifications = await Notification.find(own).sort({ createdAt: -1 }).limit(50).lean();

    // Fallback to recent system announcements if no user-specific notifications exist
    if (notifications.length === 0) {
      notifications = await Notification.find(muted).sort({ createdAt: -1 }).limit(20).lean();
    }

    return NextResponse.json({ notifications: notifications.map(serializeNotification) });
  } catch (error) {
    console.error("Notifications fetch error:", error);
    return NextResponse.json({ message: "Could not load notifications." }, { status: 500 });
  }
}

/** Marks one notification read ({ notificationId }) or all of the user's ({ all: true }). */
export async function PATCH(request: NextRequest) {
  const payload = getAuth(request);
  if (!payload) {
    return NextResponse.json({ message: "Not authenticated." }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const all = body?.all === true;
  const notificationId = typeof body?.notificationId === "string" ? body.notificationId : "";
  if (!all && !notificationId) {
    return NextResponse.json({ message: "Notification id is required." }, { status: 400 });
  }

  try {
    await connectToDatabase();
    if (all) {
      await Notification.updateMany(
        { recipient: payload.userId, readAt: { $exists: false } },
        { $set: { readAt: new Date() } }
      );
    } else {
      await Notification.updateOne(
        { _id: notificationId, recipient: payload.userId },
        { $set: { readAt: new Date() } }
      );
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Notification update error:", error);
    return NextResponse.json({ message: "Could not update notification." }, { status: 500 });
  }
}
