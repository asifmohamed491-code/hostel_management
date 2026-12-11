import { NextRequest, NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/mongodb";
import { Notification } from "@/models/Notification";
import { verifyToken, AUTH_COOKIE_NAME } from "@/lib/jwt";
import { User } from "@/models/User";
import { mutedNotificationTitles } from "@/lib/notification-preferences";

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

    // Super Admin Settings can hide notification types from their own bell.
    let visible = {};
    if (payload.role === "super_admin") {
      const admin = await User.findById(payload.userId).select("notificationPreferences").lean();
      const muted = mutedNotificationTitles(admin?.notificationPreferences);
      if (muted.length > 0) visible = { title: { $nin: muted } };
    }

    let notifications = await Notification.find({
      ...visible,
      $or: [
        { recipient: payload.userId },
        { recipient: null },
        { recipient: { $exists: false } },
      ],
    })
      .sort({ createdAt: -1 })
      .limit(50)
      .lean();

    // Fallback to recent system announcements if no user-specific notifications exist
    if (notifications.length === 0) {
      notifications = await Notification.find(visible)
        .sort({ createdAt: -1 })
        .limit(20)
        .lean();
    }

    return NextResponse.json({
      notifications: notifications.map((notification) => {
        let message = notification.message;
        // Ensure attendance notifications display actual IST time converted from the stored createdAt timestamp
        if (
          (notification.title === "Attendance Marked" ||
            notification.title === "Student Attendance Marked") &&
          notification.createdAt
        ) {
          const istTime = new Date(notification.createdAt).toLocaleTimeString("en-IN", {
            timeZone: "Asia/Kolkata",
            hour: "2-digit",
            minute: "2-digit",
            hour12: true,
          });
          message = message.replace(
            /\bat\s+\d{1,2}:\d{2}(?::\d{2})?\s*(?:[apAP][mM])?\.?/i,
            `at ${istTime}.`
          );
        }

        return {
          id: notification._id.toString(),
          title: notification.title,
          message,
          href: notification.href,
          read: Boolean(notification.readAt),
          createdAt: notification.createdAt,
        };
      }),
    });
  } catch (error) {
    console.error("Notifications fetch error:", error);
    return NextResponse.json({ message: "Could not load notifications." }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  const payload = getAuth(request);
  if (!payload) {
    return NextResponse.json({ message: "Not authenticated." }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const notificationId = typeof body?.notificationId === "string" ? body.notificationId : "";
  if (!notificationId) {
    return NextResponse.json({ message: "Notification id is required." }, { status: 400 });
  }

  try {
    await connectToDatabase();
    await Notification.updateOne(
      { _id: notificationId, recipient: payload.userId },
      { $set: { readAt: new Date() } }
    );
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Notification update error:", error);
    return NextResponse.json({ message: "Could not update notification." }, { status: 500 });
  }
}