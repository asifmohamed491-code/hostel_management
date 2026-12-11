// Response of GET /api/student/room and the data behind the "My Room" page.
// Deliberately no phone, email or other personal contact fields.

export interface Roommate {
  id: string;
  fullName: string;
  registerNumber: string | null;
  department: string | null;
  year: string | null;
}

export interface MyRoomAssigned {
  /**
   * "assigned": a Room record matches the student's room number and block.
   * "unverified": the student has a room number but no matching Room record,
   * so capacity, floor and bed counts are unknown.
   */
  status: "assigned" | "unverified";
  roomNumber: string;
  block: { name: string | null; code: string | null; description: string | null };
  room: { floor: number | null; capacity: number; occupied: number; available: number } | null;
  /** Same block and room, excluding the signed-in student. */
  roommates: Roommate[];
  /** Students counted in this room number but recorded under another block. */
  unlistedOccupants: number;
}

export type MyRoom = { status: "unassigned" } | MyRoomAssigned;
