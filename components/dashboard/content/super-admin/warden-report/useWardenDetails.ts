"use client";

// useWardenDetails.ts — loads ONE warden (plus the blocks that can be
// assigned) from the existing Manage Wardens API, GET /api/wardens/:id
// (Super Admin only; the target must have role "warden"; no password data).
// Shared by the View and Edit modals so both always show the live MongoDB record.
import { useCallback, useEffect, useState } from "react";

export interface WardenDetails {
  id: string;
  fullName: string;
  email: string;
  /** "" when the warden has no phone number saved. */
  phone: string;
  /** "" when the warden has no hostel block saved. */
  hostelBlock: string;
  createdAt: string | null;
}

export interface WardenDetailsData {
  warden: WardenDetails;
  availableBlocks: string[];
}

export type WardenDetailsState =
  | { status: "loading" }
  | { status: "error"; message: string; notFound: boolean }
  | { status: "ready"; data: WardenDetailsData };

/**
 * Same rule the Warden Report uses: Assigned only when the saved block name is
 * one of the hostel blocks that currently exist; everything else is Unassigned.
 */
export function isWardenAssigned(warden: Pick<WardenDetails, "hostelBlock">, availableBlocks: string[]): boolean {
  return warden.hostelBlock !== "" && availableBlocks.includes(warden.hostelBlock);
}

export function useWardenDetails(id: string) {
  const [state, setState] = useState<WardenDetailsState>({ status: "loading" });
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();

    async function load() {
      setState({ status: "loading" });
      try {
        const res = await fetch(`/api/wardens/${encodeURIComponent(id)}`, {
          credentials: "include",
          cache: "no-store",
          signal: controller.signal,
        });
        const body = await res.json().catch(() => null);
        if (!res.ok) {
          setState({
            status: "error",
            notFound: res.status === 404,
            message:
              (body && typeof body.message === "string" && body.message) ||
              "Unable to load this warden. Please try again.",
          });
          return;
        }
        setState({ status: "ready", data: body as WardenDetailsData });
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setState({ status: "error", notFound: false, message: "Unable to load this warden. Please try again." });
      }
    }

    void load();
    return () => controller.abort();
  }, [id, reloadKey]);

  const reload = useCallback(() => setReloadKey((k) => k + 1), []);
  return { state, reload };
}
