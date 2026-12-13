"use client";

// Warden dialog: full details plus the actions the lifecycle allows. Every Warden
// can manage every request, in any block; the API enforces the rules.
import { useState } from "react";
import { Wrench } from "lucide-react";

import { FIELD, GLASS, PRIMARY, RequestDetails } from "@/components/dashboard/content/maintenance/MaintenanceParts";
import { RoomModal as Modal } from "@/components/dashboard/content/super-admin/rooms/RoomModal";
import { useWardenRequest } from "@/hooks/useMaintenance";
import { TRANSITIONS } from "@/lib/maintenance";

type Panel = "start" | "resolve" | "reject" | "remarks" | null;

interface Props {
  requestId: string;
  /** History view: details only. */
  readOnly?: boolean;
  onClose: () => void;
  onDone: (message: string) => void;
}

export function WardenRequestModal({ requestId, readOnly = false, onClose, onDone }: Props) {
  const { data, error: loadError, act } = useWardenRequest(requestId);
  const [panel, setPanel] = useState<Panel>(null);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const request = data?.request;
  if (!request) {
    return (
      <Modal title={loadError ? "Request not available" : "Loading request"} description={requestId} icon={<Wrench className="h-[18px] w-[18px]" />} onClose={onClose}>
        {loadError ? (
          <p role="alert" className="text-[13px] font-medium text-red-500">
            {loadError}
          </p>
        ) : (
          <div aria-busy="true" aria-label="Loading request" className="h-32 animate-pulse rounded-xl bg-slate-200/50" />
        )}
        <button type="button" className={`${GLASS} mt-4 w-full`} onClick={onClose}>
          Close
        </button>
      </Modal>
    );
  }

  const can = (to: "in_progress" | "resolved" | "rejected") => !readOnly && TRANSITIONS[request.status].includes(to);
  const closed = TRANSITIONS[request.status].length === 0;
  const open = (next: Panel) => {
    setPanel(next);
    setText(next === "remarks" ? (request.remarks ?? "") : "");
    setError(null);
  };

  async function confirm() {
    if (!request || !panel || busy) return;
    const value = text.trim();
    if (panel !== "start" && !value) {
      return setError(panel === "resolve" ? "Enter a resolution note." : panel === "reject" ? "Enter the rejection reason." : "Enter the remarks.");
    }
    setBusy(true);
    const failure = await act(panel, request.version, panel === "start" ? undefined : value);
    setBusy(false);
    if (failure) return setError(failure.message); // the dialog now shows the latest version
    onDone(
      panel === "start" ? `Work started on ${request.id}.`
      : panel === "resolve" ? `${request.id} marked as resolved.`
      : panel === "reject" ? `${request.id} rejected.`
      : "Remarks saved."
    );
  }

  const labels = {
    start: ["Start work on this request?", "The student will see it as In Progress."],
    resolve: ["Mark as resolved?", "Add a resolution note for the student."],
    reject: ["Reject this request?", "Give the student a reason."],
    remarks: ["Warden remarks", "Visible to the student."],
  } as const;

  return (
    <Modal title={request.title} description={request.id} icon={<Wrench className="h-[18px] w-[18px]" />} onClose={onClose}>
      <RequestDetails request={request} showStudent />

      {!readOnly && !closed && !panel && (
        <div className="mt-4 flex flex-wrap gap-2">
          {can("in_progress") && (
            <button type="button" className={PRIMARY} onClick={() => open("start")}>
              Start Work
            </button>
          )}
          {can("resolved") && (
            <button type="button" className={PRIMARY} onClick={() => open("resolve")}>
              Mark as Resolved
            </button>
          )}
          {can("rejected") && (
            <button type="button" className={`${GLASS} hover:!border-red-300 hover:!text-red-600`} onClick={() => open("reject")}>
              Reject Request
            </button>
          )}
          <button type="button" className={GLASS} onClick={() => open("remarks")}>
            Add Warden Remarks
          </button>
        </div>
      )}

      {panel && (
        <div className="mt-4 flex flex-col gap-2 rounded-xl border border-primary/30 bg-primary/[0.05] p-3">
          <p className="text-[13px] font-semibold text-heading">{labels[panel][0]}</p>
          <p className="text-[12px] font-medium text-heading/60">{labels[panel][1]}</p>
          {panel !== "start" && (
            <textarea
              rows={3}
              maxLength={500}
              value={text}
              aria-label={panel === "resolve" ? "Resolution note" : panel === "reject" ? "Rejection reason" : "Remarks"}
              onChange={(e) => {
                setText(e.target.value);
                setError(null);
              }}
              className={FIELD}
            />
          )}
          {error && (
            <p role="alert" className="text-[12px] font-medium text-red-500">
              {error}
            </p>
          )}
          <div className="flex gap-2.5">
            <button type="button" className={`${GLASS} flex-1`} onClick={() => setPanel(null)}>
              Cancel
            </button>
            <button type="button" disabled={busy} className={`${PRIMARY} flex-1 disabled:opacity-60`} onClick={() => void confirm()}>
              {busy ? "Saving..." : "Confirm"}
            </button>
          </div>
        </div>
      )}

      <button type="button" data-autofocus className={`${GLASS} mt-4 w-full`} onClick={onClose}>
        Close
      </button>
    </Modal>
  );
}
