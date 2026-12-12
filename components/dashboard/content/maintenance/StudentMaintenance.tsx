"use client";

// Student view: submit requests and follow only their OWN requests.
import { useCallback, useState } from "react";
import { CheckCircle2, ClipboardList, Clock, Hourglass, Plus, Wrench } from "lucide-react";

import { DashboardCard } from "@/components/dashboard/content/DashboardCard";
import {
  GLASS,
  PRIMARY,
  PageHeader,
  PriorityBadge,
  RequestDetails,
  StatusBadge,
} from "@/components/dashboard/content/maintenance/MaintenanceParts";
import { RequestForm } from "@/components/dashboard/content/maintenance/RequestForm";
import { ListSkeleton } from "@/components/dashboard/content/rules/RulesParts";
import { RoomModal as Modal } from "@/components/dashboard/content/super-admin/rooms/RoomModal";
import {
  WardenReportToast as Toast,
  type ToastMessage,
} from "@/components/dashboard/content/super-admin/warden-report/WardenReportToast";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { useMaintenance } from "@/hooks/useMaintenance";
import { formatDay, locationLabel } from "@/lib/maintenance";

export function StudentMaintenance({ openNew = false }: { openNew?: boolean }) {
  const { requests, create, cancel } = useMaintenance();
  const { user, loading } = useCurrentUser();
  const [dialog, setDialog] = useState<{ type: "new" } | { type: "view" | "cancel"; id: string } | null>(openNew ? { type: "new" } : null);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const close = useCallback(() => {
    setDialog(null);
    setError(null);
  }, []);
  const dismiss = useCallback(() => setToast(null), []);

  if (!requests || loading || !user) {
    return (
      <div className="flex w-full flex-col gap-4 pt-4 xl:pt-5">
        <ListSkeleton />
      </div>
    );
  }

  // Only this student's own requests are ever read below.
  const mine = requests.filter((r) => r.createdBy.kind === "student" && r.createdBy.id === user.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const count = (s: string) => mine.filter((r) => r.status === s).length;
  const selected = dialog && dialog.type !== "new" ? (mine.find((r) => r.id === dialog.id) ?? null) : null;
  const notify = (type: "success" | "error", message: string) => setToast({ id: Date.now(), type, message });

  const cards = [
    { label: "Total Requests", value: mine.length, caption: "all my requests", Icon: ClipboardList },
    { label: "Submitted", value: count("submitted"), caption: "waiting for the warden", Icon: Hourglass },
    { label: "In Progress", value: count("in_progress"), caption: "being worked on", Icon: Clock },
    { label: "Resolved", value: count("resolved"), caption: "completed", Icon: CheckCircle2 },
  ];

  return (
    <div className="flex w-full flex-col gap-4 pt-4 xl:pt-5">
      <PageHeader home="/dashboard/student" title="Maintenance Request" subtitle="Report a problem in your room or hostel and track its progress." crumb="My Requests">
        <button type="button" className={PRIMARY} onClick={() => setDialog({ type: "new" })}>
          <Plus className="h-4 w-4" />
          New Maintenance Request
        </button>
      </PageHeader>

      <div className="grid grid-cols-2 gap-3.5 xl:grid-cols-4">
        {cards.map(({ label, value, caption, Icon }) => (
          <div key={label} className="sa-dashboard-card sa-dashboard-card--stat rounded-[22px] border border-white/60 bg-white/70 p-4 backdrop-blur-[20px]">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-heading/45">{label}</p>
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <Icon className="h-4 w-4" />
              </span>
            </div>
            <p className="mt-2 text-2xl font-bold text-heading">{value}</p>
            <p className="text-[12px] font-medium text-heading/50">{caption}</p>
          </div>
        ))}
      </div>

      <DashboardCard
        title="My Maintenance Requests"
        subtitle={`${mine.length} ${mine.length === 1 ? "request" : "requests"}`}
        icon={<Wrench className="h-[18px] w-[18px]" />}
        className="sa-dashboard-card sa-dashboard-card--pearl"
        bodyClassName="px-[15px] py-4 sm:px-[19px] sm:py-5"
      >
        {mine.length === 0 ? (
          <div className="flex flex-col items-center gap-2 py-10 text-center">
            <Wrench className="h-7 w-7 text-primary" aria-hidden />
            <p className="text-[15px] font-semibold text-heading">You have not submitted any requests.</p>
            <p className="text-[12.5px] font-medium text-heading/50">Use New Maintenance Request to report a problem.</p>
          </div>
        ) : (
          <ul className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            {mine.map((r) => (
              <li key={r.id} className="sa-student-action-btn flex flex-col gap-2 rounded-2xl border border-slate-200/80 bg-white/80 p-4 backdrop-blur-md">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[12px] font-semibold text-primary">{r.id}</span>
                  <StatusBadge status={r.status} />
                </div>
                <p className="break-words text-[14px] font-semibold text-heading">{r.title}</p>
                <p className="line-clamp-2 break-words text-[12.5px] font-medium text-heading/65">{r.description}</p>
                <p className="text-[12px] font-medium text-heading/55">
                  {r.category}, {locationLabel(r)}
                </p>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="flex items-center gap-2">
                    <PriorityBadge priority={r.priority} />
                    <span className="text-[11.5px] font-medium text-heading/45">Submitted {formatDay(r.createdAt)}</span>
                  </span>
                  <button type="button" className={GLASS} onClick={() => setDialog({ type: "view", id: r.id })} aria-label={`View request ${r.id}`}>
                    View Details
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </DashboardCard>

      {dialog?.type === "new" && (
        <Modal title="New Maintenance Request" description="Your warden will review it." icon={<Wrench className="h-[18px] w-[18px]" />} onClose={close}>
          <RequestForm
            fixed={{ block: user.hostelBlock ?? "", room: user.roomNumber ?? "" }}
            submitLabel="Submit Request"
            onCancel={close}
            onSubmit={(values) => {
              const id = create(values, { kind: "student", id: user.id, name: user.fullName, registerNumber: user.registerNumber ?? null });
              setDialog(null);
              notify("success", `Request ${id} submitted.`);
            }}
          />
        </Modal>
      )}
      {dialog && dialog.type !== "new" && !selected && (
        <Modal title="Request not found" description="" icon={<Wrench className="h-[18px] w-[18px]" />} onClose={close}>
          <p className="text-[13px] font-medium text-heading/70">This request is no longer available.</p>
          <button type="button" className={`${GLASS} mt-4 w-full`} onClick={close}>
            Close
          </button>
        </Modal>
      )}
      {selected && dialog?.type === "view" && (
        <Modal title={selected.title} description={selected.id} icon={<Wrench className="h-[18px] w-[18px]" />} onClose={close}>
          <RequestDetails request={selected} showStudent={false} />
          <div className="mt-4 flex gap-2.5">
            <button type="button" data-autofocus className={`${GLASS} flex-1`} onClick={close}>
              Close
            </button>
            {selected.status === "submitted" && (
              <button type="button" className={`${GLASS} flex-1 hover:!border-red-300 hover:!text-red-600`} onClick={() => setDialog({ type: "cancel", id: selected.id })}>
                Cancel Request
              </button>
            )}
          </div>
        </Modal>
      )}
      {selected && dialog?.type === "cancel" && (
        <Modal title="Cancel this request?" description={selected.id} icon={<Wrench className="h-[18px] w-[18px]" />} onClose={close}>
          <p className="text-[13px] font-medium text-heading/70">The warden will no longer act on it. This cannot be undone.</p>
          {error && (
            <p role="alert" className="mt-2 text-[12px] font-medium text-red-500">
              {error}
            </p>
          )}
          <div className="mt-4 flex gap-2.5">
            <button type="button" data-autofocus className={`${GLASS} flex-1`} onClick={close}>
              Keep Request
            </button>
            <button
              type="button"
              className="flex-1 rounded-xl bg-red-600 px-4 py-2.5 text-[13px] font-semibold text-white hover:bg-red-700"
              onClick={() => {
                const result = cancel(selected.id, user.id);
                if (!result.ok) return setError(result.error);
                setDialog(null);
                notify("success", `Request ${selected.id} cancelled.`);
              }}
            >
              Cancel Request
            </button>
          </div>
        </Modal>
      )}
      <Toast toast={toast} onDismiss={dismiss} />
    </div>
  );
}
