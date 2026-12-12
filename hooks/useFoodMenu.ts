"use client";

// The global food menu from the API. Reloads on open, on return to the page,
// after the user's own changes and every 12 seconds while the page is visible,
// so other people's changes appear within 15 seconds.
import { useEffect, useState } from "react";
import type { FoodItem, FoodMenuResponse, MealId, MenuScope } from "@/lib/food-menu";

const REFRESH_MS = 12_000;
const FALLBACK = "Unable to load the food menu. Please try again.";

export interface ItemInput {
  scope: MenuScope;
  date: string;
  meal: MealId;
  name: string;
  description: string;
  startTime?: string;
  endTime?: string;
}

/** Resolves to an error message, or null on success. */
async function send(url: string, method: string, body?: object): Promise<{ message: string; status: number } | null> {
  try {
    const res = await fetch(url, {
      method,
      credentials: "include",
      headers: body ? { "Content-Type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
    if (res.ok) return null;
    const data = await res.json().catch(() => null);
    return { message: data?.message ?? "Something went wrong. Please try again.", status: res.status };
  } catch {
    return { message: "Network error. Please try again.", status: 0 };
  }
}

export function useFoodMenu(from: string, to: string) {
  const [data, setData] = useState<FoodMenuResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    let busy = false;

    async function load() {
      if (busy || document.visibilityState !== "visible") return;
      busy = true;
      try {
        const res = await fetch(`/api/food-menu?from=${from}&to=${to}`, {
          credentials: "include",
          cache: "no-store",
          signal: controller.signal,
        });
        const body = await res.json().catch(() => null);
        if (!res.ok || !body) {
          if (res.status === 401 || res.status === 403) setData(null);
          throw new Error(body?.message ?? FALLBACK);
        }
        setData(body as FoodMenuResponse);
        setError(null);
      } catch (err) {
        if (!controller.signal.aborted) setError(err instanceof Error ? err.message : FALLBACK);
      } finally {
        busy = false;
      }
    }

    void load();
    const timer = window.setInterval(load, REFRESH_MS);
    window.addEventListener("focus", load);
    document.addEventListener("visibilitychange", load);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      window.removeEventListener("focus", load);
      document.removeEventListener("visibilitychange", load);
    };
  }, [from, to, reloadKey]);

  const reload = () => setReloadKey((key) => key + 1);

  async function change(url: string, method: string, body?: object) {
    const failure = await send(url, method, body);
    reload(); // also after a conflict, to show the latest menu
    return failure;
  }

  return {
    data,
    /** False while a newly selected range is still loading. */
    ready: data?.from === from && data.to === to,
    error,
    reload,
    saveItem: (input: ItemInput, item?: FoodItem) =>
      item
        ? change(`/api/food-menu/items/${item.id}`, "PATCH", {
            ...input,
            version: item.version,
            from: { date: item.date, meal: item.meal },
          })
        : change("/api/food-menu/items", "POST", input),
    deleteItem: (item: FoodItem, scope: MenuScope) =>
      change(
        `/api/food-menu/items/${item.id}?${new URLSearchParams({ scope, date: item.date, meal: item.meal, version: String(item.version) })}`,
        "DELETE"
      ),
    restoreWeekly: (date: string, meal: MealId) =>
      change(`/api/food-menu/overrides?${new URLSearchParams({ date, meal })}`, "DELETE"),
  };
}
