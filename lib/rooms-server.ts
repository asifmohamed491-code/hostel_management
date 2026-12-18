// lib/rooms-server.ts
//
// Server-only room queries shared by the Super Admin and Warden APIs, so both
// roles always see the same numbers. Occupancy is DERIVED from students
// (User.roomNumber === Room.roomNumber), never stored (see lib/hostel-rooms.ts).
import { isValidObjectId } from "mongoose";

import { listBlockNames, loadAllRoomRows, exactCaseInsensitive } from "@/lib/hostel-block-data";
import {
  ROOM_PAGE_SIZE,
  compareRoomNumbers,
  getRoomStatus,
  type RoomDirectoryResponse,
  type RoomRow,
} from "@/lib/hostel-rooms";
import { Room } from "@/models/Room";
import { User } from "@/models/User";

function positiveInt(value: string | null, fallback: number): number {
  const n = Number(value);
  return Number.isSafeInteger(n) && n > 0 ? n : fallback;
}

const byBlockThenNumber = (a: RoomRow, b: RoomRow) =>
  a.hostelBlock.localeCompare(b.hostelBlock, undefined, { numeric: true }) || compareRoomNumbers(a, b);

/** GET ...?page=&limit=&query=&block=&status= — filtered, paginated rooms plus the all-room summary. */
export async function loadRoomDirectory(params: URLSearchParams): Promise<RoomDirectoryResponse> {
  const needle = (params.get("query") ?? "").trim().slice(0, 30).toLowerCase();
  const block = (params.get("block") ?? "").trim();
  const status = params.get("status") ?? "";

  const [all, blocks] = await Promise.all([loadAllRoomRows(), listBlockNames()]);

  const matches = all
    .filter((room) => !needle || room.roomNumber.toLowerCase().includes(needle))
    .filter((room) => !block || block === "all" || room.hostelBlock === block)
    .filter((room) => !status || status === "all" || getRoomStatus(room) === status)
    .sort(byBlockThenNumber);

  const limit = Math.min(50, positiveInt(params.get("limit"), ROOM_PAGE_SIZE));
  const totalPages = Math.max(1, Math.ceil(matches.length / limit));
  const page = Math.min(totalPages, positiveInt(params.get("page"), 1));

  return {
    rooms: matches.slice((page - 1) * limit, page * limit),
    total: matches.length,
    page,
    limit,
    totalPages,
    summary: {
      total: all.length,
      available: all.filter((room) => getRoomStatus(room) === "available").length,
      occupied: all.filter((room) => room.occupied > 0).length,
      full: all.filter((room) => getRoomStatus(room) === "full").length,
    },
    blocks,
  };
}

/** Every room that still has at least one free bed, block by block. */
export async function loadVacantRooms() {
  const all = (await loadAllRoomRows()).sort(byBlockThenNumber);
  const vacant = all.filter((room) => room.occupied < room.capacity);
  const blocks = [...new Set(all.map((room) => room.hostelBlock))];
  return {
    rooms: vacant,
    blocks: blocks.map((name) => {
      const rooms = all.filter((room) => room.hostelBlock === name);
      const capacity = rooms.reduce((sum, r) => sum + r.capacity, 0);
      const occupied = rooms.reduce((sum, r) => sum + Math.min(r.occupied, r.capacity), 0);
      return {
        name,
        rooms: rooms.length,
        vacantRooms: rooms.filter((r) => r.occupied < r.capacity).length,
        emptyRooms: rooms.filter((r) => r.occupied === 0).length,
        capacity,
        freeBeds: capacity - occupied,
      };
    }),
    summary: {
      totalRooms: all.length,
      vacantRooms: vacant.length,
      emptyRooms: vacant.filter((room) => room.occupied === 0).length,
      freeBeds: vacant.reduce((sum, room) => sum + (room.capacity - room.occupied), 0),
    },
  };
}

/** One room and the students in it, or null when the id is not a room. */
export async function loadRoomWithStudents(id: string) {
  if (!/^[a-f\d]{24}$/i.test(id) || !isValidObjectId(id)) return { error: "Invalid room ID.", status: 400 } as const;

  const room = await Room.findById(id).select("roomNumber hostelBlock capacity floor createdAt updatedAt").lean();
  if (!room) return { error: "Room not found.", status: 404 } as const;

  const roomNumber = room.roomNumber.trim();
  const students = await User.find({ role: "student", roomNumber })
    .select("fullName registerNumber department year roomNumber")
    .sort({ fullName: 1 })
    .lean();

  return {
    body: {
      room: {
        id: room._id.toString(),
        roomNumber,
        hostelBlock: room.hostelBlock.trim(),
        capacity: room.capacity,
        floor: room.floor ?? null,
        createdAt: room.createdAt ?? null,
        updatedAt: room.updatedAt ?? null,
      },
      students: students.map((s) => ({
        id: s._id.toString(),
        fullName: s.fullName,
        registerNumber: s.registerNumber?.trim() || null,
        department: s.department?.trim() || null,
        year: s.year?.trim() || null,
        roomNumber,
      })),
    },
  } as const;
}

export type AllotmentResult =
  | { ok: true; message: string; student: { id: string; fullName: string; roomNumber: string | null; hostelBlock: string | null } }
  | { ok: false; message: string; status: number };

/**
 * Put a student in a room (roomNumber) or take them out of their room (null).
 * The room must exist and have a free bed; the student's block follows the room.
 */
export async function allotRoom(studentId: string, roomNumber: string | null): Promise<AllotmentResult> {
  if (!isValidObjectId(studentId)) return { ok: false, message: "Invalid student.", status: 400 };

  const student = await User.findOne({ _id: studentId, role: "student" }).select("fullName roomNumber hostelBlock");
  if (!student) return { ok: false, message: "Student not found.", status: 404 };

  const current = student.roomNumber?.trim() || null;

  if (roomNumber === null) {
    if (!current) return { ok: false, message: `${student.fullName} has no room to vacate.`, status: 409 };
    student.roomNumber = undefined;
    await student.save();
    return {
      ok: true,
      message: `${student.fullName} was removed from room ${current}.`,
      student: { id: student.id, fullName: student.fullName, roomNumber: null, hostelBlock: student.hostelBlock ?? null },
    };
  }

  const room = await Room.findOne({ roomNumber: exactCaseInsensitive(roomNumber.trim()) })
    .select("roomNumber hostelBlock capacity")
    .lean();
  if (!room) return { ok: false, message: "Room not found.", status: 404 };

  const target = room.roomNumber.trim();
  if (current === target) return { ok: false, message: `${student.fullName} is already in room ${target}.`, status: 409 };

  const occupants = await User.countDocuments({ role: "student", roomNumber: target });
  if (occupants >= room.capacity) {
    return { ok: false, message: `Room ${target} is full (${room.capacity} of ${room.capacity} beds taken).`, status: 409 };
  }

  student.roomNumber = target;
  student.hostelBlock = room.hostelBlock.trim();
  await student.save();

  // Two wardens could take the last bed at the same moment: if the room went
  // over capacity, undo this move instead of overfilling it.
  if ((await User.countDocuments({ role: "student", roomNumber: target })) > room.capacity) {
    await User.updateOne(
      { _id: student._id },
      current ? { $set: { roomNumber: current } } : { $unset: { roomNumber: "" } }
    );
    return { ok: false, message: `Room ${target} just became full. Pick another room.`, status: 409 };
  }

  return {
    ok: true,
    message: current
      ? `${student.fullName} moved from room ${current} to ${target}.`
      : `${student.fullName} was allotted room ${target}.`,
    student: { id: student.id, fullName: student.fullName, roomNumber: target, hostelBlock: room.hostelBlock.trim() },
  };
}
