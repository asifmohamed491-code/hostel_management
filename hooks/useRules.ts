"use client";

// Rules from the API. Like the Food Menu, a page reloads on opening, on returning
// to the tab, after the user's own changes and every 12 seconds while visible,
// so other people's changes appear within 15 seconds.
import { useEffect, useState } from "react";
import type { Rule, RuleListResponse, StudentRuleResponse } from "@/lib/rules";

const REFRESH_MS = 12_000;
const FALLBACK = "Unable to load the rules. Please try again.";

export interface Failure {
  message: string;
  status: number;
  field?: string;
}

function useLiveJson<T>(url: string) {
  const [state, setState] = useState<{ url: string; body: T } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    let busy = false;

    async function load() {
      if (busy || document.visibilityState !== "visible") return;
      busy = true;
      try {
        const res = await fetch(url, { credentials: "include", cache: "no-store", signal: controller.signal });
        const body = await res.json().catch(() => null);
        if (!res.ok || !body) {
          if (res.status === 401 || res.status === 403) setState(null);
          throw new Error(body?.message ?? FALLBACK);
        }
        setState({ url, body: body as T });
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
  }, [url, reloadKey]);

  return {
    data: state?.body ?? null,
    /** False while newly chosen filters are still loading. */
    ready: state?.url === url,
    error,
    reload: () => setReloadKey((k) => k + 1),
  };
}

async function send(url: string, method: string, body?: object): Promise<Failure | null> {
  try {
    const res = await fetch(url, {
      method,
      credentials: "include",
      headers: body ? { "Content-Type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
    if (res.ok) return null;
    const data = await res.json().catch(() => null);
    return { message: data?.message ?? "Something went wrong. Please try again.", status: res.status, field: data?.field };
  } catch {
    return { message: "Network error. Please try again.", status: 0 };
  }
}

export interface RuleInput {
  title: string;
  category: string;
  description: string;
  priority: string;
  status: string;
  effectiveDate: string | null;
}

export function useWardenRules(filters: { page: number; query: string; category: string; status: string }) {
  const params = new URLSearchParams({ page: String(filters.page), limit: "20", query: filters.query });
  if (filters.category !== "all") params.set("category", filters.category);
  if (filters.status !== "all") params.set("status", filters.status);
  const live = useLiveJson<RuleListResponse>(`/api/rules?${params}`);

  // Every change reloads the list, also after a failure, to show the latest rules.
  async function change(url: string, method: string, body?: object) {
    const failure = await send(url, method, body);
    live.reload();
    return failure;
  }

  return {
    ...live,
    saveRule: (input: RuleInput, rule?: Rule) =>
      rule ? change(`/api/rules/${rule.id}`, "PATCH", { ...input, version: rule.version }) : change("/api/rules", "POST", input),
    deleteRule: (rule: Rule) => change(`/api/rules/${rule.id}?version=${rule.version}`, "DELETE"),
    setStatus: (rule: Rule, status: "draft" | "published") =>
      change(`/api/rules/${rule.id}/${status === "published" ? "publish" : "unpublish"}`, "POST", { version: rule.version }),
  };
}

export function useStudentRules(filters: { query: string; category: string }) {
  const params = new URLSearchParams({ query: filters.query });
  if (filters.category !== "all") params.set("category", filters.category);
  return useLiveJson<StudentRuleResponse>(`/api/student/rules?${params}`);
}

/** Fetches one rule (View), so the dialog shows the latest saved version. */
export async function fetchRule(id: string): Promise<{ rule?: Rule; error?: string }> {
  try {
    const res = await fetch(`/api/rules/${id}`, { credentials: "include", cache: "no-store" });
    const body = await res.json().catch(() => null);
    return res.ok ? { rule: body.rule } : { error: body?.message ?? FALLBACK };
  } catch {
    return { error: "Network error. Please try again." };
  }
}
