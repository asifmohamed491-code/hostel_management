// app/api/food-feedback/route.ts
//   GET  /api/food-feedback — a Student gets only their own entries; a Warden or
//        Super Admin gets every entry from every block (newest first)
//   POST /api/food-feedback — a Student submits, or edits the same day, their
//        feedback for one of today's meals (one entry per meal and date)
import { NextRequest, NextResponse } from "next/server";

import { getAuthPayload } from "@/lib/auth";
import { formatFeedbackId, LOW_RATING_MAX, mealLabel } from "@/lib/food-feedback";
import { submitSchema, toFeedbackDto } from "@/lib/food-feedback-server";
import { todayKey } from "@/lib/food-menu";
import { connectToDatabase } from "@/lib/mongodb";
import { nextSequence } from "@/models/Counter";
import { FoodFeedback } from "@/models/FoodFeedback";
import { Notification } from "@/models/Notification";
import { User } from "@/models/User";

export const dynamic = "force-dynamic";

const fail = (message: string, status: number) => NextResponse.json({ message }, { status });

export async function GET(request: NextRequest) {
  try {
    const payload = getAuthPayload(request);
    if (!payload) return fail("Not authenticated.", 401);

    await connectToDatabase();
    const filter = payload.role === "student" ? { student: payload.userId } : {};
    const docs = await FoodFeedback.find(filter).sort({ date: -1, createdAt: -1 }).limit(2000).lean();

    return NextResponse.json({ entries: docs.map(toFeedbackDto) });
  } catch (error) {
    console.error("List food feedback error:", error);
    return fail("Something went wrong. Please try again.", 500);
  }
}

export async function POST(request: NextRequest) {
  try {
    const payload = getAuthPayload(request);
    if (!payload) return fail("Not authenticated.", 401);
    if (payload.role !== "student") return fail("Only students can submit food feedback.", 403);

    const parsed = submitSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Invalid feedback.", 400);
    const input = parsed.data;

    // The server's own date decides what "today" is.
    if (input.date !== todayKey()) return fail("Feedback can only be submitted or edited for today's meals.", 400);

    await connectToDatabase();
    const student = await User.findOne({ _id: payload.userId, role: "student" })
      .select("fullName registerNumber hostelBlock roomNumber")
      .lean();
    if (!student) return fail("Your student account could not be found.", 404);

    const existing = await FoodFeedback.findOne({ student: student._id, meal: input.meal, date: input.date });
    if (existing) {
      // Status, review and response stay: only the student's own content changes.
      existing.ratings = input.ratings;
      existing.comment = input.comment;
      await existing.save();
      return NextResponse.json({ mode: "updated", entry: toFeedbackDto(existing.toObject()) });
    }

    const doc = await FoodFeedback.create({
      seq: await nextSequence("foodFeedback"),
      student: student._id,
      studentInfo: {
        name: student.fullName,
        registerNumber: student.registerNumber?.trim() || "",
        block: student.hostelBlock?.trim() || "",
        room: student.roomNumber?.trim() || "",
      },
      meal: input.meal,
      date: input.date,
      mealStart: input.mealStart,
      mealEnd: input.mealEnd,
      menuItems: input.menuItems,
      ratings: input.ratings,
      comment: input.comment,
    });

    // A poor rating needs a warden's attention: tell every warden.
    if (input.ratings.overall <= LOW_RATING_MAX) {
      const wardens = await User.find({ role: "warden" }).select("_id").lean();
      if (wardens.length) {
        await Notification.insertMany(
          wardens.map((w) => ({
            recipient: w._id,
            title: "Low Food Rating",
            message: `${student.fullName} rated ${mealLabel(input.meal)} ${input.ratings.overall}/5 (${formatFeedbackId(doc.seq)}).`,
            href: "/dashboard/warden/food-feedback",
          }))
        ).catch((err) => console.warn("Low rating notification failed:", err));
      }
    }

    return NextResponse.json({ mode: "created", entry: toFeedbackDto(doc.toObject()) }, { status: 201 });
  } catch (error) {
    if ((error as { code?: number }).code === 11000) {
      return fail("You already submitted feedback for this meal. Refresh and edit it instead.", 409);
    }
    console.error("Submit food feedback error:", error);
    return fail("Something went wrong. Please try again.", 500);
  }
}
