"use client";

// Phase 1 store: preview data kept in this browser's localStorage, so a Warden's
// changes show on the Student page in the same browser. No server, no database.
// Phase 2: replace this hook with API calls.
import { useSyncExternalStore } from "react";
import type { FoodItem } from "@/lib/food-menu";
import { sampleFoodItems } from "@/lib/food-menu-sample";

const KEY = "oasys:food-menu-preview";
const listeners = new Set<() => void>();
let cache: FoodItem[] | null = null;

function load(): FoodItem[] {
  try {
    const saved = JSON.parse(window.localStorage.getItem(KEY) ?? "null");
    if (Array.isArray(saved)) return saved as FoodItem[];
  } catch {
    // Storage blocked or corrupt: fall back to the sample menu.
  }
  return sampleFoodItems();
}

function write(items: FoodItem[]) {
  cache = items;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(items));
  } catch {
    // The change still applies until the page is reloaded.
  }
  listeners.forEach((notify) => notify());
}

function subscribe(notify: () => void) {
  listeners.add(notify);
  const onStorage = (event: StorageEvent) => {
    if (event.key === KEY) {
      cache = null;
      notify();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(notify);
    window.removeEventListener("storage", onStorage);
  };
}

const snapshot = () => (cache ??= load());

export function useFoodMenu() {
  // null during server rendering, so dates always use the viewer's time zone.
  const items = useSyncExternalStore(subscribe, snapshot, () => null);

  /** Adds or updates; the item's timing applies to its whole meal that day. */
  function saveItem(item: FoodItem) {
    const rest = snapshot().filter((other) => other.id !== item.id);
    const next = rest.map((other) =>
      other.date === item.date && other.meal === item.meal
        ? { ...other, startTime: item.startTime, endTime: item.endTime }
        : other
    );
    write([...next, item]);
  }

  const deleteItem = (id: string) => write(snapshot().filter((item) => item.id !== id));

  return { items, saveItem, deleteItem };
}
