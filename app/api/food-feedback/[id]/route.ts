// PATCH /api/food-feedback/:id — a Warden marks feedback as reviewed
// ({ action: "review" }) or responds to it ({ action: "respond", text }).
// Each change is a single conditional update, so if another Warden acted first
// the request is refused with the current status instead of overwriting it.
import { NextRequest, NextResponse } from "next/server";

import { getAuthPayload } from "@/lib/auth";
import { mealLabel } from "@/lib/food-feedback";
import { actionSchema, parseFeedbackId, toFeedbackDto } from "@/lib/food-feedback-server";
import { connectToDatabase } from "@/lib/mongodb";
import { FoodFeedback } from "@/models/FoodFeedback";
import { Notification } from "@/models/Notification";
import { User } from "@/models/User";

export const dynamic = "force-dynamic";

const fail = (message: string, status: number, entry?: unknown) =>
  NextResponse.json({ message, ...(entry ? { entry } : {}) }, { status });

export async function PATCH(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const payload = getAuthPayload(request);
    if (!payload) return fail("Not authenticated.", 401);
    if (payload.role !== "warden") return fail("Only a warden can review food feedback.", 403);

    const seq = parseFeedbackId((await context.params).id);
    if (seq === null) return fail("This feedback could not be found.", 404);

    const parsed = actionSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Invalid request.", 400);

    await connectToDatabase();
    const warden = await User.findOne({ _id: payload.userId, role: "warden" }).select("fullName hostelBlock").lean();
    if (!warden) return fail("Your warden account could not be found.", 404);
    const by = { id: warden._id.toString(), name: warden.fullName, block: warden.hostelBlock?.trim() || "" };
    const now = new Date();

    const updated =
      parsed.data.action === "review"
        ? await FoodFeedback.findOneAndUpdate(
            { seq, status: "pending_review" },
            { $set: { status: "reviewed", reviewedAt: now, reviewedBy: by } },
            { new: true }
          ).lean()
        : await FoodFeedback.findOneAndUpdate(
            { seq, status: { $ne: "responded" } },
            { $set: { status: "responded", response: { text: parsed.data.text, at: now, by } } },
            { new: true }
          ).lean();

    if (!updated) {
      const current = await FoodFeedback.findOne({ seq }).lean();
      if (!current) return fail("This feedback could not be found.", 404);
      const entry = toFeedbackDto(current);
      if (current.status === "responded") return fail("Another warden has already responded to this feedback.", 409, entry);
      return fail("Another warden has already marked this feedback as reviewed.", 409, entry);
    }

    if (parsed.data.action === "respond") {
      await Notification.create({
        recipient: updated.student,
        title: "Food Feedback Response",
        message: `${warden.fullName} replied to your ${mealLabel(updated.meal)} feedback: "${parsed.data.text.slice(0, 120)}"`,
        href: "/dashboard/student/food-feedback",
      }).catch((err) => console.warn("Feedback response notification failed:", err));
    }

    return NextResponse.json({ entry: toFeedbackDto(updated) });
  } catch (error) {
    console.error("Update food feedback error:", error);
    return NextResponse.json({ message: "Something went wrong. Please try again." }, { status: 500 });
  }
}
