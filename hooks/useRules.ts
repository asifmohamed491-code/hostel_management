"use client";

// Phase 1 store: preview data kept in this browser's localStorage, so a Warden's
// changes show on the Student page in the same browser only. No server, no database.
// Phase 2: replace this hook with API calls.
import { useSyncExternalStore } from "react";
import type { Rule, RuleStatus } from "@/lib/rules";
import { sampleRules } from "@/lib/rules-sample";

const KEY = "oasys:rules-preview";
const listeners = new Set<() => void>();
let cache: Rule[] | null = null;

function load(): Rule[] {
  try {
    const saved = JSON.parse(window.localStorage.getItem(KEY) ?? "null");
    if (Array.isArray(saved)) return saved as Rule[];
  } catch {
    // Storage blocked or corrupt: use the sample rules.
  }
  return sampleRules();
}

function write(rules: Rule[]) {
  cache = rules;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(rules));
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
const stamp = () => new Date().toISOString();

export function useRules() {
  // null while server rendering and until the browser has loaded the rules.
  const rules = useSyncExternalStore(subscribe, snapshot, () => null);

  return {
    rules,
    saveRule: (rule: Rule) => {
      const rest = snapshot().filter((r) => r.id !== rule.id);
      write([{ ...rule, updatedAt: stamp() }, ...rest]);
    },
    deleteRule: (id: string) => write(snapshot().filter((r) => r.id !== id)),
    setStatus: (id: string, status: RuleStatus) =>
      write(snapshot().map((r) => (r.id === id ? { ...r, status, updatedAt: stamp() } : r))),
  };
}
