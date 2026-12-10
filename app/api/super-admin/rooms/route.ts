// app/api/super-admin/rooms/route.ts
//   GET  /api/super-admin/rooms?page=1&limit=10&query=&block=&status=
//        — the Rooms directory: filtered, paginated rooms plus all-room summary
//   GET  /api/super-admin/rooms?block=<block name> — that block's rooms with derived occupancy
//   POST /api/super-admin/rooms                    — create a room in an existing block
// Super Admin only. Room.roomNumber is unique across ALL blocks in the
// existing schema, so a duplicate number is rejected wherever it already is.
import { NextRequest, NextResponse } from "next/server";

import { connectToDatabase } from "@/lib/mongodb";
import { HostelBlock } from "@/models/HostelBlock";
import { Room } from "@/models/Room";
import { requireSuperAdmin } from "@/lib/require-super-admin";
import { roomCreateSchema } from "@/lib/hostel-validation";
import {
  blockExists,
  exactCaseInsensitive,
  listBlockNames,
  loadAllRoomRows,
  loadRoomRows,
  toSingleRoomRow,
} from "@/lib/hostel-block-data";
import {
  ROOM_PAGE_SIZE,
  compareRoomNumbers,
  getRoomStatus,
  type RoomDirectoryResponse,
} from "@/lib/hostel-rooms";

export const dynamic = "force-dynamic";

const SERVER_ERROR = { message: "Something went wrong. Please try again." };

function positiveInt(value: string | null, fallback: number): number {
  const n = Number(value);
  return Number.isSafeInteger(n) && n > 0 ? n : fallback;
}

async function loadDirectory(params: URLSearchParams): Promise<RoomDirectoryResponse> {
  const needle = (params.get("query") ?? "").trim().slice(0, 30).toLowerCase();
  const block = (params.get("block") ?? "").trim();
  const status = params.get("status") ?? "";

  const [all, blocks] = await Promise.all([loadAllRoomRows(), listBlockNames()]);

  const matches = all
    .filter((room) => !needle || room.roomNumber.toLowerCase().includes(needle))
    .filter((room) => !block || block === "all" || room.hostelBlock === block)
    .filter((room) => !status || status === "all" || getRoomStatus(room) === status)
    .sort(
      (a, b) =>
        a.hostelBlock.localeCompare(b.hostelBlock, undefined, { numeric: true }) ||
        compareRoomNumbers(a, b)
    );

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

export async function GET(request: NextRequest) {
  try {
    const denied = requireSuperAdmin(request);
    if (denied) return denied;

    // "page" selects the all-blocks directory; without it, the one-block view.
    if (request.nextUrl.searchParams.has("page")) {
      await connectToDatabase();
      return NextResponse.json(await loadDirectory(request.nextUrl.searchParams), { status: 200 });
    }

    const block = (request.nextUrl.searchParams.get("block") ?? "").trim();
    if (!block || block.length > 60) {
      return NextResponse.json({ message: "A valid hostel block is required." }, { status: 400 });
    }

    await connectToDatabase();

    if (!(await blockExists(block))) {
      return NextResponse.json({ message: "Hostel block not found." }, { status: 404 });
    }

    const [rooms, details] = await Promise.all([
      loadRoomRows(block),
      HostelBlock.findOne({ name: block }).select("name code description").lean(),
    ]);

    return NextResponse.json(
      {
        block: {
          name: block,
          code: details?.code ?? null,
          description: details?.description?.trim() ? details.description.trim() : null,
          registered: Boolean(details),
        },
        rooms,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("List rooms error:", error);
    return NextResponse.json(SERVER_ERROR, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const denied = requireSuperAdmin(request);
    if (denied) return denied;

    const body = await request.json().catch(() => null);
    const parsed = roomCreateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { message: parsed.error.issues[0]?.message ?? "Invalid room details." },
        { status: 400 }
      );
    }
    const { hostelBlock, roomNumber, capacity, floor } = parsed.data;

    await connectToDatabase();

    if (!(await blockExists(hostelBlock))) {
      return NextResponse.json({ message: "Hostel block not found." }, { status: 404 });
    }

    if (await Room.exists({ roomNumber: exactCaseInsensitive(roomNumber) })) {
      return NextResponse.json(
        { message: "A room with this number already exists." },
        { status: 409 }
      );
    }

    const room = await Room.create({
      roomNumber,
      hostelBlock,
      capacity,
      ...(typeof floor === "number" ? { floor } : {}),
    });

    return NextResponse.json(
      {
        message: "Room created successfully.",
        room: toSingleRoomRow(
          {
            _id: room._id,
            roomNumber: room.roomNumber,
            hostelBlock: room.hostelBlock,
            capacity: room.capacity,
            floor: room.floor,
          },
          0
        ),
      },
      { status: 201 }
    );
  } catch (error) {
    if (typeof error === "object" && error !== null && (error as { code?: number }).code === 11000) {
      return NextResponse.json(
        { message: "A room with this number already exists." },
        { status: 409 }
      );
    }
    console.error("Create room error:", error);
    return NextResponse.json(SERVER_ERROR, { status: 500 });
  }
}
