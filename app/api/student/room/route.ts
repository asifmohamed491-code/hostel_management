// GET /api/student/room — the signed-in student's own room and roommates.
//
// The student is identified ONLY by the session cookie; no query parameter or
// body is read. Rules follow the existing code:
//  - occupancy: students whose roomNumber equals the room's number
//    (lib/hostel-rooms.ts, as in the Super Admin directory)
//  - roommates: students with the same hostel block AND room number
//    (as in GET /api/students?roommates=true)
import { NextRequest, NextResponse } from "next/server";
import { isValidObjectId } from "mongoose";

import { getAuthPayload } from "@/lib/auth";
import { exactCaseInsensitive } from "@/lib/hostel-block-data";
import { connectToDatabase } from "@/lib/mongodb";
import type { MyRoom } from "@/lib/student-my-room";
import { HostelBlock } from "@/models/HostelBlock";
import { Room } from "@/models/Room";
import { User } from "@/models/User";

export const dynamic = "force-dynamic";

const HEADERS = { "Cache-Control": "private, no-store" };

function reply(body: MyRoom | { message: string }, status = 200) {
  return NextResponse.json(body, { status, headers: HEADERS });
}

export async function GET(request: NextRequest) {
  try {
    const payload = getAuthPayload(request);
    if (!payload || !isValidObjectId(payload.userId)) {
      return reply({ message: "Not authenticated." }, 401);
    }
    if (payload.role !== "student") return reply({ message: "Students only." }, 403);

    await connectToDatabase();

    const student = await User.findById(payload.userId).select("role roomNumber hostelBlock").lean();
    if (!student) return reply({ message: "Not authenticated." }, 401);
    // The database role wins over an older token.
    if (student.role !== "student") return reply({ message: "Students only." }, 403);

    const roomNumber = student.roomNumber?.trim();
    if (!roomNumber) return reply({ status: "unassigned" });
    const blockName = student.hostelBlock?.trim() || null;

    const [roomDoc, blockDoc, mates] = await Promise.all([
      Room.findOne({ roomNumber }).select("hostelBlock capacity floor").lean(),
      blockName
        ? HostelBlock.findOne({ name: exactCaseInsensitive(blockName) }).select("name code description").lean()
        : null,
      blockName
        ? User.find({
            role: "student",
            roomNumber,
            hostelBlock: exactCaseInsensitive(blockName),
            _id: { $ne: student._id },
          })
            // Allow-list: nothing else about a roommate leaves the database.
            .select("fullName registerNumber department year")
            .sort({ fullName: 1 })
            .lean()
        : [],
    ]);

    // A room with this number in ANOTHER block is not this student's room.
    const matched =
      roomDoc && blockName && roomDoc.hostelBlock.trim().toLowerCase() === blockName.toLowerCase()
        ? roomDoc
        : null;

    let room = null;
    let unlistedOccupants = 0;
    if (matched) {
      const occupied = await User.countDocuments({ role: "student", roomNumber });
      room = {
        floor: typeof matched.floor === "number" ? matched.floor : null,
        capacity: matched.capacity,
        occupied,
        available: Math.max(0, matched.capacity - occupied),
      };
      unlistedOccupants = Math.max(0, occupied - 1 - mates.length);
    }

    return reply({
      status: matched ? "assigned" : "unverified",
      roomNumber,
      block: {
        name: blockDoc?.name ?? blockName,
        code: blockDoc?.code || null,
        description: blockDoc?.description || null,
      },
      room,
      roommates: mates.map((mate) => ({
        id: mate._id.toString(),
        fullName: mate.fullName,
        registerNumber: mate.registerNumber || null,
        department: mate.department || null,
        year: mate.year || null,
      })),
      unlistedOccupants,
    });
  } catch (error) {
    console.error("My room error:", error);
    return reply({ message: "Something went wrong. Please try again." }, 500);
  }
}
