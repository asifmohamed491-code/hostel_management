// Types for the Student "My Room" page. They mirror fields the project already
// stores (Room, HostelBlock, User) so Phase 2 can return this shape from an API.
// Deliberately no phone, email or other personal contact fields.

export interface Roommate {
  id: string;
  fullName: string;
  registerNumber: string | null;
  department: string | null;
  year: string | null;
}

export interface MyRoom {
  roomNumber: string;
  /** 0 = ground floor; null when not recorded. */
  floor: number | null;
  capacity: number;
  block: { name: string; code: string | null; description: string | null };
  /** Excludes the signed-in student. */
  roommates: Roommate[];
}
