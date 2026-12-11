"use client";

// The single data source for the My Room page. Loads on each visit, and again
// when the tab is returned to (at most once every 30 seconds).
import { useCallback, useEffect, useState } from "react";
import type { MyRoom } from "@/lib/student-my-room";

const REFRESH_AFTER_MS = 30_000;
const FALLBACK = "Unable to load your room. Please try again.";

export function useMyRoom() {
  const [data, setData] = useState<MyRoom | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    let startedAt = 0;
    let busy = false;

    async function load() {
      busy = true;
      startedAt = Date.now();
      try {
        const res = await fetch("/api/student/room", {
          credentials: "include",
          cache: "no-store",
          signal: controller.signal,
        });
        const body = await res.json().catch(() => null);
        if (!res.ok || !body) {
          // Don't keep showing room details to an expired or wrong session.
          if (res.status === 401 || res.status === 403) setData(null);
          throw new Error(body?.message ?? FALLBACK);
        }
        setData(body as MyRoom);
        setError(null);
      } catch (err) {
        if (controller.signal.aborted) return;
        setError(err instanceof Error ? err.message : FALLBACK);
      } finally {
        busy = false;
      }
    }

    function onVisible() {
      if (document.visibilityState === "visible" && !busy && Date.now() - startedAt > REFRESH_AFTER_MS) {
        void load();
      }
    }

    void load();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      controller.abort();
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [reloadKey]);

  const retry = useCallback(() => {
    setError(null);
    setReloadKey((key) => key + 1);
  }, []);

  // A failed background refresh keeps the last good data on screen.
  return { data, loading: !data && !error, error: data ? null : error, retry };
}
