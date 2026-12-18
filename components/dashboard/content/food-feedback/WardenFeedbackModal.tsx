"use client";

// Warden dialog: full details plus the actions the lifecycle allows. Every Warden can review and
// respond to every Student's feedback, in any block. The store enforces the rules, so an action that
// another Warden has already taken is refused with a message instead of being applied twice.
import { useRef, useState } from "react";
import { CheckCheck, MessageSquareText, Send } from "lucide-react";

import { FeedbackDetails } from "@/components/dashboard/content/food-feedback/FeedbackDetails";
import { FIELD, GLASS, PRIMARY } from "@/components/dashboard/content/food-feedback/FeedbackParts";
import { RoomModal as Modal } from "@/components/dashboard/content/super-admin/rooms/RoomModal";
import { useFoodFeedback } from "@/hooks/useFoodFeedback";
import { RESPONSE_MAX, mealLabel, type FeedbackWarden } from "@/lib/food-feedback";

interface Props {
  id: string;
  /** Null while the warden's own account is still unknown: actions stay disabled. */
  warden: FeedbackWarden | null;
  onClose: () => void;
  onDone: (message: string) => void;
}

export function WardenFeedbackModal({ id, warden, onClose, onDone }: Props) {
  const { entries, actions } = useFoodFeedback();
  const entry = entries.find((e) => e.id === id);
  const [responding, setResponding] = useState(false);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const locked = useRef(false);
  const [busy, setBusy] = useState(false);

  if (!entry) {
    return (
      <Modal title="Feedback not available" description={id} icon={<MessageSquareText className="h-[18px] w-[18px]" />} onClose={onClose}>
        <p role="alert" className="text-[13px] font-medium text-red-500">
          This feedback no longer exists.
        </p>
        <button type="button" data-autofocus className={`${GLASS} mt-4 w-full`} onClick={onClose}>
          Close
        </button>
      </Modal>
    );
  }

  const canReview = entry.status === "pending_review";
  const canRespond = entry.status !== "responded";

  async function review() {
    if (!entry || !warden || locked.current) return;
    locked.current = true;
    setBusy(true);
    const result = await actions.markReviewed(entry.id);
    if (!result.ok) {
      setError(result.error); // the dialog now shows the latest status
      locked.current = false;
      setBusy(false);
      return;
    }
    onDone(`${entry.id} marked as reviewed.`);
  }

  async function submitResponse() {
    if (!entry || !warden || locked.current) return;
    locked.current = true;
    setBusy(true);
    const result = await actions.respond(entry.id, text);
    if (!result.ok) {
      setError(result.error);
      locked.current = false;
      setBusy(false);
      return;
    }
    onDone(`Response sent to ${entry.student.name} for ${entry.id}.`);
  }

  return (
    <Modal
      title={`${mealLabel(entry.meal)} Feedback`}
      description={`${entry.id}, ${entry.student.name}`}
      icon={<MessageSquareText className="h-[18px] w-[18px]" />}
      onClose={onClose}
    >
      <FeedbackDetails entry={entry} showStudent />

      {!responding && (canReview || canRespond) && (
        <div className="mt-4 flex flex-wrap gap-2">
          {canRespond && (
            <button type="button" className={PRIMARY} disabled={!warden} onClick={() => { setResponding(true); setError(null); }}>
              <Send className="h-3.5 w-3.5" aria-hidden />
              Respond to Feedback
            </button>
          )}
          {canReview && (
            <button type="button" className={GLASS} disabled={!warden} onClick={review}>
              <CheckCheck className="h-3.5 w-3.5" aria-hidden />
              Mark as Reviewed
            </button>
          )}
        </div>
      )}

      {responding && (
        <div className="mt-4 flex flex-col gap-2 rounded-xl border border-primary/30 bg-primary/[0.05] p-3">
          <label className="flex flex-col gap-1 text-[13px] font-semibold text-heading">
            <span>
              Warden Response
              <span className="text-red-500" aria-hidden>
                {" "}
                *
              </span>
            </span>
            <span className="text-[12px] font-medium text-heading/60">The student will see this in their feedback history.</span>
            <textarea
              rows={4}
              maxLength={RESPONSE_MAX}
              value={text}
              data-autofocus
              aria-invalid={error ? true : undefined}
              onChange={(e) => {
                setText(e.target.value);
                setError(null);
              }}
              className={`${FIELD} mt-1 font-medium`}
            />
            <span className="self-end text-[11px] font-medium text-heading/45">
              {text.length}/{RESPONSE_MAX}
            </span>
          </label>
          {error && (
            <p role="alert" className="text-[12px] font-medium text-red-500">
              {error}
            </p>
          )}
          <div className="flex gap-2.5">
            <button
              type="button"
              className={`${GLASS} flex-1`}
              onClick={() => {
                setResponding(false);
                setText("");
                setError(null);
              }}
            >
              Cancel
            </button>
            <button type="button" disabled={busy || !warden} className={`${PRIMARY} flex-1 disabled:opacity-60`} onClick={submitResponse}>
              {busy ? "Submitting..." : "Submit Response"}
            </button>
          </div>
        </div>
      )}

      {!responding && error && (
        <p role="alert" className="mt-3 text-[12px] font-medium text-red-500">
          {error}
        </p>
      )}

      {!responding && (
        <button type="button" data-autofocus={!canRespond ? true : undefined} className={`${GLASS} mt-4 w-full`} onClick={onClose}>
          Close
        </button>
      )}
    </Modal>
  );
}
