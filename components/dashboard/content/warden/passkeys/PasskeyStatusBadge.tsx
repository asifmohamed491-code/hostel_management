"use client";

// PasskeyStatusBadge.tsx — accessible status & backup-eligibility pills
// matching OASYS glassmorphism badge styling (StudentBadges.tsx).
import { CheckCircle2, Clock, KeyRound, ShieldAlert, ShieldCheck, ShieldOff, XCircle } from "lucide-react";
import { cn } from "@/lib/cn";
import type { CredentialView, OverviewStatusValue } from "@/lib/passkey/client-types";

const STATUS_CONFIG: Record<
  OverviewStatusValue,
  {
    label: string;
    tone: string;
    dot: string;
    Icon: typeof ShieldCheck;
  }
> = {
  approved: {
    label: "Approved",
    tone: "bg-emerald-50 text-emerald-700 ring-emerald-200/70",
    dot: "bg-emerald-500",
    Icon: ShieldCheck,
  },
  pending_approval: {
    label: "Pending Approval",
    tone: "bg-amber-50 text-amber-800 ring-amber-200/80",
    dot: "bg-amber-500",
    Icon: Clock,
  },
  rejected: {
    label: "Rejected",
    tone: "bg-rose-50 text-rose-700 ring-rose-200/80",
    dot: "bg-rose-500",
    Icon: XCircle,
  },
  revoked: {
    label: "Revoked",
    tone: "bg-red-50 text-red-700 ring-red-200/80",
    dot: "bg-red-500",
    Icon: ShieldOff,
  },
  none: {
    label: "Not Registered",
    tone: "bg-slate-100/90 text-slate-600 ring-slate-200/80",
    dot: "bg-slate-400",
    Icon: KeyRound,
  },
};

export function PasskeyStatusBadge({
  status,
  className,
}: {
  status: OverviewStatusValue;
  className?: string;
}) {
  const cfg = STATUS_CONFIG[status] ?? STATUS_CONFIG.none;
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-[11.5px] font-semibold ring-1 ring-inset",
        cfg.tone,
        className
      )}
    >
      <span className={cn("h-1.5 w-1.5 rounded-full", cfg.dot)} aria-hidden />
      {cfg.label}
    </span>
  );
}

export function AuthorizationOpenBadge({ purpose }: { purpose?: string }) {
  return (
    <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-primary/10 px-2.5 py-0.5 text-[11px] font-semibold text-primary ring-1 ring-inset ring-primary/20">
      <CheckCircle2 className="h-3 w-3" aria-hidden />
      {purpose === "replacement" ? "Replacement Authorized" : "Authorized"}
    </span>
  );
}

export function BackupEligibilityBadge({ credential }: { credential: CredentialView | null }) {
  if (!credential) {
    return <span className="text-heading/35">—</span>;
  }

  if (credential.backupEligible) {
    return (
      <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-800 ring-1 ring-inset ring-amber-200/70">
        <ShieldAlert className="h-3 w-3 shrink-0 text-amber-600" aria-hidden />
        {credential.backedUp ? "Backed Up" : "Backup Eligible"}
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-emerald-50/80 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-200/70">
      <ShieldCheck className="h-3 w-3 shrink-0 text-emerald-600" aria-hidden />
      Device-Bound
    </span>
  );
}
