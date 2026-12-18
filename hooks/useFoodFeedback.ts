"use client";

// The shared Food Feedback store as React state. Student and Warden pages both
// call this (see lib/food-feedback-store.ts: data comes from /api/food-feedback).
import { useSyncExternalStore } from "react";
import { feedbackStore } from "@/lib/food-feedback-store";

export function useFoodFeedback() {
  const { ready, entries, error } = useSyncExternalStore(
    feedbackStore.subscribe,
    feedbackStore.getSnapshot,
    feedbackStore.getServerSnapshot
  );
  return { ready, entries, error, actions: feedbackStore };
}
