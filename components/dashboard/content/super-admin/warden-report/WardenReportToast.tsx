"use client";

// WardenReportToast.tsx — small success / error toast for the Warden Report.
// The project has no shared toast component, so this mirrors the existing
// success notice style (emerald, CheckCircle2) used on the Hostel Blocks page,
// adds a red error variant, auto-dismisses after 5 seconds and can be closed.
// It portals to <body> (above the modal) and is announced to screen readers.
import { useEffect, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { AlertCircle, CheckCircle2, X } from "lucide-react";

import { cn } from "@/lib/cn";

export interface ToastMessage {
  id: number;
  type: "success" | "error";
  message: string;
}

const TOAST_MS = 5000;
const subscribe = () => () => {};

export function WardenReportToast({ toast, onDismiss }: { toast: ToastMessage | null; onDismiss: () => void }) {
  const mounted = useSyncExternalStore(
    subscribe,
    () => true,
    () => false
  );

  // A new toast (new id) restarts the timer.
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(onDismiss, TOAST_MS);
    return () => clearTimeout(timer);
  }, [toast, onDismiss]);

  if (!mounted || !toast) return null;
  const success = toast.type === "success";

  return createPortal(
    <div className="pointer-events-none fixed inset-x-3 bottom-4 z-[400] flex justify-center sm:inset-x-auto sm:bottom-6 sm:right-6 sm:justify-end">
      <div
        role={success ? "status" : "alert"}
        className={cn(
          "pointer-events-auto flex w-full max-w-sm items-start gap-2.5 rounded-2xl border px-3.5 py-3 text-[12.5px] font-semibold shadow-[0_12px_32px_rgba(76,29,149,0.22)] backdrop-blur-md",
          success
            ? "border-emerald-200/80 bg-emerald-50/95 text-emerald-700"
            : "border-red-200/80 bg-red-50/95 text-red-600"
        )}
      >
        {success ? (
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
        ) : (
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
        )}
        <p className="min-w-0 flex-1 break-words">{toast.message}</p>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss notification"
          className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full opacity-70 transition-opacity hover:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>,
    document.body
  );
}
