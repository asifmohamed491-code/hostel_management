// TEMPORARY SAMPLE DATA (Phase 1, frontend only). None of this comes from the
// database. Delete this file when useMyRoom() calls a real API.
import type { MyRoom } from "@/lib/student-my-room";

export const SAMPLE_ROOM: MyRoom = {
  roomNumber: "SAMPLE-101",
  floor: 1,
  capacity: 4,
  block: { name: "Sample Block", code: "SB", description: "Placeholder block description." },
  roommates: [
    { id: "s1", fullName: "Sample Student One", registerNumber: "SAMPLE001", department: "Computer Science", year: "3rd Year" },
    { id: "s2", fullName: "Sample Student Two", registerNumber: "SAMPLE002", department: "Electronics", year: "2nd Year" },
  ],
};

/** "?preview=" values for checking the empty states during Phase 1. */
export function getSampleRoom(preview?: string): MyRoom | null {
  if (preview === "unassigned") return null;
  if (preview === "no-roommates") return { ...SAMPLE_ROOM, roommates: [] };
  return SAMPLE_ROOM;
}
