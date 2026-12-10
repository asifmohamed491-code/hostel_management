// app/api/super-admin/rooms/[id]/route.ts
//   PATCH  /api/super-admin/rooms/:id — edit a room's number, block, floor and/or capacity
//   DELETE /api/super-admin/rooms/:id — delete a room that has no students
//
// Student assignments are stored on the STUDENT (User.roomNumber), so this
// endpoint protects them instead of overwriting anything:
//  - capacity can't go below the number of students currently in the room
//  - a room that has students can't be renumbered, moved to another block or
//    deleted (that would orphan them); reassign the students first
// Super Admin only.
import { NextRequest, NextResponse } from "next/server";
import { isValidObjectId } from "mongoose";

import { connectToDatabase } from "@/lib/mongodb";
import { Room } from "@/models/Room";
import { User } from "@/models/User";
import { requireSuperAdmin } from "@/lib/require-super-admin";
import { roomUpdateSchema } from "@/lib/hostel-validation";
import {
  ROOM_FIELDS,
  blockExists,
  countLinkedStudents,
  exactCaseInsensitive,
  toSingleRoomRow,
} from "@/lib/hostel-block-data";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

export async function PATCH(request: NextRequest, context: RouteContext) {
  try {
    const denied = requireSuperAdmin(request);
    if (denied) return denied;

    const { id } = await context.params;
    if (!/^[a-f\d]{24}$/i.test(id) || !isValidObjectId(id)) {
      return NextResponse.json({ message: "Invalid room ID." }, { status: 400 });
    }

    const body = await request.json().catch(() => null);
    const parsed = roomUpdateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { message: parsed.error.issues[0]?.message ?? "Invalid room details." },
        { status: 400 }
      );
    }

    await connectToDatabase();

    const room = await Room.findById(id).select(ROOM_FIELDS).lean();
    if (!room) {
      return NextResponse.json({ message: "Room not found." }, { status: 404 });
    }

    const currentNumber = room.roomNumber.trim();
    const occupants = await User.countDocuments({ role: "student", roomNumber: currentNumber });
    const { roomNumber, capacity, floor, hostelBlock } = parsed.data;

    if (capacity !== undefined && capacity < occupants) {
      return NextResponse.json(
        {
          message: `${occupants} ${occupants === 1 ? "student is" : "students are"} assigned to this room, so its capacity can't be lower than ${occupants}.`,
        },
        { status: 409 }
      );
    }

    const renaming = roomNumber !== undefined && roomNumber !== currentNumber;

    const moving = hostelBlock !== undefined && hostelBlock !== room.hostelBlock.trim();
    const linked = renaming || moving ? await countLinkedStudents(currentNumber) : 0;

    if (moving && linked > 0) {
      return NextResponse.json(
        { message: "Students are assigned to this room, so its block can't be changed. Reassign them first." },
        { status: 409 }
      );
    }
    if (moving && !(await blockExists(hostelBlock))) {
      return NextResponse.json({ message: "Hostel block not found." }, { status: 404 });
    }

    if (renaming && linked > 0) {
      return NextResponse.json(
        {
          message: "Students are assigned to this room, so its number can't be changed. Reassign them first.",
        },
        { status: 409 }
      );
    }

    if (
      renaming &&
      (await Room.exists({ roomNumber: exactCaseInsensitive(roomNumber), _id: { $ne: id } }))
    ) {
      return NextResponse.json(
        { message: "A room with this number already exists." },
        { status: 409 }
      );
    }

    const $set: Record<string, string | number> = {};
    if (roomNumber !== undefined) $set.roomNumber = roomNumber;
    if (capacity !== undefined) $set.capacity = capacity;
    if (moving) $set.hostelBlock = hostelBlock;
    if (typeof floor === "number") $set.floor = floor;

    await Room.updateOne(
      { _id: id },
      { $set, ...(floor === null ? { $unset: { floor: 1 } } : {}) },
      { runValidators: true }
    );

    const updated = await Room.findById(id).select(ROOM_FIELDS).lean();
    if (!updated) {
      return NextResponse.json({ message: "Room not found." }, { status: 404 });
    }

    return NextResponse.json(
      { message: "Room updated successfully.", room: toSingleRoomRow(updated, occupants) },
      { status: 200 }
    );
  } catch (error) {
    if (typeof error === "object" && error !== null && (error as { code?: number }).code === 11000) {
      return NextResponse.json(
        { message: "A room with this number already exists." },
        { status: 409 }
      );
    }
    console.error("Update room error:", error);
    return NextResponse.json(
      { message: "Something went wrong. Please try again." },
      { status: 500 }
    );
  }
}

export async function DELETE(request: NextRequest, context: RouteContext) {
  try {
    const denied = requireSuperAdmin(request);
    if (denied) return denied;

    const { id } = await context.params;
    if (!/^[a-f\d]{24}$/i.test(id) || !isValidObjectId(id)) {
      return NextResponse.json({ message: "Invalid room ID." }, { status: 400 });
    }

    await connectToDatabase();

    const room = await Room.findById(id).select("roomNumber").lean();
    if (!room) {
      return NextResponse.json({ message: "Room not found." }, { status: 404 });
    }

    const linked = await countLinkedStudents(room.roomNumber);
    if (linked > 0) {
      return NextResponse.json(
        {
          message: `Room ${room.roomNumber} can't be deleted because ${linked} ${linked === 1 ? "student is" : "students are"} assigned to it. Reassign them first.`,
        },
        { status: 409 }
      );
    }

    const result = await Room.deleteOne({ _id: id });
    if (result.deletedCount === 0) {
      return NextResponse.json({ message: "Room not found." }, { status: 404 });
    }

    return NextResponse.json({ message: "Room deleted successfully." }, { status: 200 });
  } catch (error) {
    console.error("Delete room error:", error);
    return NextResponse.json(
      { message: "Something went wrong. Please try again." },
      { status: 500 }
    );
  }
}
