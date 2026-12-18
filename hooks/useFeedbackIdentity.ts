"use client";

// Who is acting on the Food Feedback pages: the REAL signed-in account from
// /api/auth/me. The server also checks the role on every request.
import { useMemo } from "react";

import { useCurrentUser } from "@/hooks/useCurrentUser";
import type { FeedbackStudent, FeedbackWarden } from "@/lib/food-feedback";

const NOT_ASSIGNED = "Not assigned";

export function useStudentIdentity() {
  const { user, loading } = useCurrentUser();
  const identity = useMemo<FeedbackStudent | null>(() => {
    if (!user || user.role !== "student") return null;
    return {
      key: user.id,
      name: user.fullName,
      registerNumber: user.registerNumber || NOT_ASSIGNED,
      block: user.hostelBlock || NOT_ASSIGNED,
      room: user.roomNumber || NOT_ASSIGNED,
    };
  }, [user]);
  return { identity, loading };
}

export function useWardenIdentity() {
  const { user, loading } = useCurrentUser();
  const identity = useMemo<FeedbackWarden | null>(() => {
    if (!user || user.role !== "warden") return null;
    return { key: user.id, name: user.fullName, block: user.hostelBlock || "All blocks" };
  }, [user]);
  return { identity, loading };
}
