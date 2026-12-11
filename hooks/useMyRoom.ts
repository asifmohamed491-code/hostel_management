// The single data source for the My Room page.
// Phase 2: replace the body with a fetch that returns the same shape
// (data: null means no room assigned) and remove isSample.
import { getSampleRoom } from "@/lib/student-my-room-sample";
import type { MyRoom } from "@/lib/student-my-room";

export function useMyRoom(preview?: string): {
  data: MyRoom | null;
  loading: boolean;
  error: string | null;
  isSample: boolean;
} {
  return { data: getSampleRoom(preview), loading: false, error: null, isSample: true };
}
