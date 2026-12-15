"use client";

// Loads JSON and keeps it fresh: on opening, on returning to the tab, on demand
// (reload) and every 12 seconds while the page is visible. Same pattern as the
// Food Menu and Rules hooks, so other people's changes appear within 15 seconds.
import { useEffect, useState } from "react";

const REFRESH_MS = 12_000;
const FALLBACK = "Unable to load the data. Please try again.";

export function useLiveJson<T>(url: string | null, intervalMs: number = REFRESH_MS) {
  const [state, setState] = useState<{ url: string; body: T } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (!url) return;
    const controller = new AbortController();
    let busy = false;

    async function load() {
      if (busy || document.visibilityState !== "visible") return;
      busy = true;
      try {
        const res = await fetch(url as string, { credentials: "include", cache: "no-store", signal: controller.signal });
        const body = await res.json().catch(() => null);
        if (!res.ok || !body) {
          if (res.status === 401 || res.status === 403) setState(null);
          throw new Error(body?.message ?? FALLBACK);
        }
        setState({ url: url as string, body: body as T });
        setError(null);
      } catch (err) {
        if (!controller.signal.aborted) setError(err instanceof Error ? err.message : FALLBACK);
      } finally {
        busy = false;
      }
    }

    void load();
    const timer = intervalMs > 0 ? window.setInterval(load, intervalMs) : 0;
    window.addEventListener("focus", load);
    document.addEventListener("visibilitychange", load);
    return () => {
      controller.abort();
      if (timer) window.clearInterval(timer);
      window.removeEventListener("focus", load);
      document.removeEventListener("visibilitychange", load);
    };
  }, [url, intervalMs, reloadKey]);

  return {
    data: state?.body ?? null,
    /** False while newly chosen filters are still loading. */
    ready: state !== null && state.url === url,
    error,
    reload: () => setReloadKey((k) => k + 1),
  };
}
