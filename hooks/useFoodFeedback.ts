"use client";

// The shared Food Feedback preview store as React state. Student and Warden pages both call this,
// so they always see the same entries (see lib/food-feedback-store.ts for the limits of the store).
import { useSyncExternalStore } from "react";
import { feedbackStore } from "@/lib/food-feedback-store";

export function useFoodFeedback() {
  const { ready, entries } = useSyncExternalStore(
    feedbackStore.subscribe,
    feedbackStore.getSnapshot,
    feedbackStore.getServerSnapshot
  );
  return { ready, entries, actions: feedbackStore };
}
