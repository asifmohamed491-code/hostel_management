"use client";

// Who is acting on the Food Feedback pages.
//
// By default this is the REAL signed-in account from /api/auth/me (useCurrentUser). A Student is
// matched to their feedback by register number, so the project's demo accounts line up with the
// sample history.
//
// In development builds only, a preview switcher lets one browser act as Student A / Student B /
// Warden A / Warden B, so the cross-role workflow can be tried without signing out and in. It only
// changes which identity these pages use; it never touches the JWT, the cookie or the middleware.
import { useMemo, useSyncExternalStore } from "react";

import { useCurrentUser } from "@/hooks/useCurrentUser";
import { PERSONAS, isPersonaId, type FeedbackStudent, type FeedbackWarden, type PersonaId } from "@/lib/food-feedback";

/** False in production builds, so the switcher can never reach real users. */
export const PERSONA_SWITCHER_ENABLED = process.env.NODE_ENV !== "production";

const PERSONA_KEY = "oasys:food-feedback:persona:v1";
const NOT_ASSIGNED = "Not assigned";

let chosen: PersonaId | null | undefined;
const listeners = new Set<() => void>();

function readChosen(): PersonaId | null {
  if (chosen === undefined) {
    try {
      const raw = window.sessionStorage.getItem(PERSONA_KEY);
      chosen = isPersonaId(raw) ? raw : null;
    } catch {
      chosen = null;
    }
  }
  return chosen;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function choose(next: PersonaId | null) {
  chosen = next;
  try {
    if (next) window.sessionStorage.setItem(PERSONA_KEY, next);
    else window.sessionStorage.removeItem(PERSONA_KEY);
  } catch {
    // In-memory only.
  }
  listeners.forEach((listener) => listener());
}

export interface PersonaSwitcher {
  options: { id: PersonaId; label: string; detail: string }[];
  active: PersonaId | null;
  accountLabel: string;
  select: (id: PersonaId | null) => void;
}

function usePersona(role: "student" | "warden") {
  const { user, loading } = useCurrentUser();
  const stored = useSyncExternalStore(subscribe, readChosen, () => null);
  const options = PERSONAS.filter((p) => p.role === role);
  const persona = PERSONA_SWITCHER_ENABLED ? options.find((p) => p.id === stored) : undefined;

  const switcher: PersonaSwitcher | null = PERSONA_SWITCHER_ENABLED
    ? {
        options: options.map(({ id, label, detail }) => ({ id, label, detail })),
        active: persona?.id ?? null,
        accountLabel: user ? `My account (${user.fullName})` : "My account",
        select: choose,
      }
    : null;

  return { user, loading: persona ? false : loading, persona, switcher };
}

export function useStudentIdentity() {
  const { user, loading, persona, switcher } = usePersona("student");
  const identity = useMemo<FeedbackStudent | null>(() => {
    if (persona?.student) return persona.student;
    if (!user || user.role !== "student") return null;
    return {
      key: user.registerNumber || user.id,
      name: user.fullName,
      registerNumber: user.registerNumber || NOT_ASSIGNED,
      block: user.hostelBlock || NOT_ASSIGNED,
      room: user.roomNumber || NOT_ASSIGNED,
    };
  }, [persona, user]);
  return { identity, loading, switcher };
}

export function useWardenIdentity() {
  const { user, loading, persona, switcher } = usePersona("warden");
  const identity = useMemo<FeedbackWarden | null>(() => {
    if (persona?.warden) return persona.warden;
    if (!user || user.role !== "warden") return null;
    return { key: user.id, name: user.fullName, block: user.hostelBlock || "All blocks" };
  }, [persona, user]);
  return { identity, loading, switcher };
}
