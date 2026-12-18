"use client";

import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, ChevronLeft, ChevronRight, Eye, EyeOff, FileText, Layers, Pencil, Plus, RotateCcw, ScrollText, Search, Trash2 } from "lucide-react";

import {
  Badge,
  CATEGORY_ICONS,
  CategoryTag,
  FIELD,
  GLASS,
  ListSkeleton,
  LoadError,
  PRIMARY,
  PageHeader,
  RULE_CATEGORIES,
  effective,
} from "@/components/dashboard/content/rules/RulesParts";
import { RuleFormModal } from "@/components/dashboard/content/rules/RuleFormModal";
import { RoomModal as Modal } from "@/components/dashboard/content/super-admin/rooms/RoomModal";
import {
  WardenReportToast as Toast,
  type ToastMessage,
} from "@/components/dashboard/content/super-admin/warden-report/WardenReportToast";
import { DashboardCard } from "@/components/dashboard/content/DashboardCard";
import { DashboardReveal, DashboardSwap } from "@/components/dashboard/motion/DashboardMotion";
import { fetchRule, useWardenRules, type Failure } from "@/hooks/useRules";
import { cn } from "@/lib/cn";
import { categoryLabel, formatUpdated, type Rule } from "@/lib/rules";

type Dialog = { type: "form"; rule?: Rule } | { type: "view" | "delete"; rule: Rule } | null;
const NO_FILTERS = { query: "", category: "all", status: "all" };

function ViewRule({ rule: listed, onClose }: { rule: Rule; onClose: () => void }) {
  const [rule, setRule] = useState<Rule | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    void fetchRule(listed.id).then((r) => {
      if (cancelled) return;
      if (r.rule) setRule(r.rule);
      else setError(r.error ?? "Unable to load this rule.");
    });
    return () => {
      cancelled = true;
    };
  }, [listed.id]);

  return (
    <Modal title={(rule ?? listed).title} description={categoryLabel((rule ?? listed).category)} icon={<ScrollText className="h-[18px] w-[18px]" />} onClose={onClose}>
      {error ? (
        <p role="alert" className="text-[13px] font-medium text-red-500">
          {error}
        </p>
      ) : !rule ? (
        <div aria-busy="true" aria-label="Loading rule" className="h-24 animate-pulse rounded-xl bg-slate-200/50" />
      ) : (
        <>
          <div className="flex flex-wrap gap-2">
            <Badge tone={rule.status}>{rule.status === "published" ? "Published" : "Draft"}</Badge>
            <Badge tone={rule.priority === "important" ? "important" : "plain"}>{rule.priority === "important" ? "Important" : "Normal"}</Badge>
          </div>
          <p className="mt-3 whitespace-pre-line break-words text-[13px] font-medium text-heading/75">{rule.description}</p>
          <p className="mt-3 text-[12px] font-medium text-heading/50">
            {effective(rule) ? `Effective ${effective(rule)}. ` : ""}Updated {formatUpdated(rule.updatedAt)}
          </p>
        </>
      )}
      <button type="button" data-autofocus className={`${GLASS} mt-4 w-full`} onClick={onClose}>
        Close
      </button>
    </Modal>
  );
}

export function WardenRules() {
  const [filters, setFilters] = useState(NO_FILTERS);
  const [search, setSearch] = useState(""); // debounced copy of filters.query
  const [page, setPage] = useState(1);
  const { data, ready, error, reload, saveRule, deleteRule, setStatus } = useWardenRules({ page, query: search, category: filters.category, status: filters.status });
  const [dialog, setDialog] = useState<Dialog>(null);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const close = useCallback(() => setDialog(null), []);
  const dismiss = useCallback(() => setToast(null), []);

  useEffect(() => {
    const timer = setTimeout(() => setSearch(filters.query.trim()), 300);
    return () => clearTimeout(timer);
  }, [filters.query]);

  useEffect(() => {
    // The server clamps an out-of-range page. Only trust a response for the current request:
    // right after clicking Next, `data` is still the previous page.
    if (data && ready && data.page !== page) setPage(data.page);
  }, [data, ready, page]);

  const notify = (type: "success" | "error", message: string) => setToast({ id: Date.now(), type, message });
  function update(patch: Partial<typeof NO_FILTERS>) {
    setFilters({ ...filters, ...patch });
    setPage(1);
  }

  /** Shows the server's message for a failed action; closes dialogs about a rule that changed. */
  function failed(failure: Failure) {
    setDialog(null);
    notify("error", failure.message);
  }

  async function togglePublish(rule: Rule) {
    if (busy) return;
    setBusy(true);
    const next = rule.status === "published" ? "draft" : "published";
    const failure = await setStatus(rule, next);
    setBusy(false);
    if (failure) failed(failure);
    else notify("success", next === "published" ? "Rule published." : "Rule unpublished.");
  }

  async function confirmDelete(rule: Rule) {
    if (busy) return;
    setBusy(true);
    const failure = await deleteRule(rule);
    setBusy(false);
    if (failure) return failed(failure);
    setDialog(null);
    notify("success", "Rule deleted.");
  }

  if (!data) {
    return (
      <div className="flex w-full flex-col gap-4 pt-4 xl:pt-5">
        {error ? <LoadError message={error} onRetry={reload} /> : <ListSkeleton />}
      </div>
    );
  }

  const { rules, summary } = data;
  const active = JSON.stringify(filters) !== JSON.stringify(NO_FILTERS);
  const cards = [
    { label: "Total Rules", value: summary.total, caption: "all rules", Icon: FileText },
    { label: "Published Rules", value: summary.published, caption: "visible to students", Icon: CheckCircle2 },
    { label: "Draft Rules", value: summary.draft, caption: "not published", Icon: EyeOff },
    { label: "Total Categories", value: summary.categories, caption: `of ${RULE_CATEGORIES.length} in use`, Icon: Layers },
  ];

  return (
    <DashboardReveal className="flex w-full flex-col gap-4 pt-4 xl:pt-5">
      <PageHeader home="/dashboard/warden" subtitle="Create and manage the hostel rules shown to all students.">
        <button type="button" className={`${PRIMARY} mt-3 sm:hidden`} onClick={() => setDialog({ type: "form" })}>
          <Plus className="h-4 w-4" />
          Add Rule
        </button>
      </PageHeader>
      {error && <LoadError message={error} onRetry={reload} />}

      <div data-reveal-group className="grid grid-cols-2 gap-3.5 xl:grid-cols-4">
        {cards.map(({ label, value, caption, Icon }) => (
          <div key={label} className="sa-dashboard-card sa-dashboard-card--stat rounded-[22px] border border-white/60 bg-white/70 p-4 backdrop-blur-[20px]">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-heading/45">{label}</p>
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <Icon className="h-4 w-4" />
              </span>
            </div>
            <p data-count className="mt-2 text-2xl font-bold text-heading">{value}</p>
            <p className="text-[12px] font-medium text-heading/50">{caption}</p>
          </div>
        ))}
      </div>

      <DashboardCard
        title="Hostel Rules"
        subtitle={`Showing ${data.total} of ${summary.total} rules`}
        icon={<ScrollText className="h-[18px] w-[18px]" />}
        className="sa-dashboard-card sa-dashboard-card--pearl"
        bodyClassName="flex flex-col gap-4 px-[15px] py-4 sm:px-[19px] sm:py-5"
      >
        <div className="flex flex-col gap-2.5 xl:flex-row xl:items-center">
          <label className="relative block flex-1">
            <span className="sr-only">Search rules</span>
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-heading/40" />
            <input type="search" value={filters.query} maxLength={60} onChange={(e) => update({ query: e.target.value })} placeholder="Search by title or description" className={`${FIELD} pl-9`} />
          </label>
          <select aria-label="Category" value={filters.category} onChange={(e) => update({ category: e.target.value })} className={`${FIELD} xl:w-52`}>
            <option value="all">All Categories</option>
            {RULE_CATEGORIES.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>
          <select aria-label="Status" value={filters.status} onChange={(e) => update({ status: e.target.value })} className={`${FIELD} xl:w-40`}>
            <option value="all">All Status</option>
            <option value="published">Published</option>
            <option value="draft">Draft</option>
          </select>
          <button type="button" className={GLASS} disabled={!active} onClick={() => { setFilters(NO_FILTERS); setSearch(""); setPage(1); }}>
            <RotateCcw className="h-3.5 w-3.5" />
            Reset
          </button>
          <button type="button" className={`${PRIMARY} hidden sm:inline-flex`} onClick={() => setDialog({ type: "form" })}>
            <Plus className="h-4 w-4" />
            Add Rule
          </button>
        </div>

        <div aria-live="polite">
        <DashboardSwap id={`${data.page}|${search}|${filters.category}|${filters.status}`} ready={ready} className={ready ? "" : "opacity-60 transition-opacity"}>
          {summary.total === 0 ? (
            <p className="py-10 text-center text-[13px] font-medium text-heading/50">No rules yet. Use Add Rule to create the first one.</p>
          ) : rules.length === 0 ? (
            <p className="py-10 text-center text-[13px] font-medium text-heading/50">No rules match your search or filters.</p>
          ) : (
            <ul data-rows className="flex flex-col gap-2.5">
              {rules.map((rule) => {
                const Icon = CATEGORY_ICONS[rule.category];
                const date = effective(rule);
                return (
                  <li
                    key={rule.id}
                    className={cn(
                      "sa-student-action-btn flex flex-col gap-3 rounded-2xl border bg-white/80 p-3.5 backdrop-blur-md lg:flex-row lg:items-start",
                      rule.priority === "important" ? "border-primary/40 border-l-4 border-l-primary" : "border-slate-200/80"
                    )}
                  >
                    <span className="hidden h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary sm:flex">
                      <Icon className="h-[18px] w-[18px]" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="break-words text-[14px] font-semibold text-heading">{rule.title}</p>
                        {rule.priority === "important" && <Badge tone="important">Important</Badge>}
                        <Badge tone={rule.status}>{rule.status === "published" ? "Published" : "Draft"}</Badge>
                      </div>
                      <div className="mt-0.5">
                        <CategoryTag category={rule.category} />
                      </div>
                      <p className="mt-1.5 line-clamp-2 break-words text-[12.5px] font-medium text-heading/65">{rule.description}</p>
                      <p className="mt-1.5 text-[11.5px] font-medium text-heading/45">
                        {date ? `Effective ${date}. ` : ""}Updated {formatUpdated(rule.updatedAt)}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-1.5 lg:max-w-[260px] lg:justify-end">
                      <button type="button" className={GLASS} onClick={() => setDialog({ type: "view", rule })} aria-label={`View ${rule.title}`}>
                        <Eye className="h-3.5 w-3.5" />
                        View
                      </button>
                      <button type="button" className={GLASS} onClick={() => setDialog({ type: "form", rule })} aria-label={`Edit ${rule.title}`}>
                        <Pencil className="h-3.5 w-3.5" />
                        Edit
                      </button>
                      <button type="button" className={GLASS} disabled={busy} aria-label={`${rule.status === "published" ? "Unpublish" : "Publish"} ${rule.title}`} onClick={() => void togglePublish(rule)}>
                        {rule.status === "published" ? "Unpublish" : "Publish"}
                      </button>
                      <button type="button" className={`${GLASS} hover:!border-red-300 hover:!text-red-600`} onClick={() => setDialog({ type: "delete", rule })} aria-label={`Delete ${rule.title}`}>
                        <Trash2 className="h-3.5 w-3.5" />
                        Delete
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </DashboardSwap>
        </div>

        {data.totalPages > 1 && (
          <div className="flex items-center justify-center gap-2">
            <button type="button" className={GLASS} disabled={data.page <= 1} onClick={() => setPage(data.page - 1)}>
              <ChevronLeft className="h-3.5 w-3.5" />
              Previous
            </button>
            <span className="px-1 text-[12.5px] font-semibold text-heading/60">
              {data.page} / {data.totalPages}
            </span>
            <button type="button" className={GLASS} disabled={data.page >= data.totalPages} onClick={() => setPage(data.page + 1)}>
              Next
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </DashboardCard>

      {dialog?.type === "form" && (
        <RuleFormModal
          rule={dialog.rule}
          onClose={close}
          onSave={async (input) => {
            const failure = await saveRule(input, dialog.rule);
            if (!failure) {
              setDialog(null);
              notify("success", dialog.rule ? "Rule updated." : "Rule added.");
              return null;
            }
            // Someone else changed or deleted this rule: close so the latest can be reopened.
            if (dialog.rule && (failure.status === 404 || (failure.status === 409 && !failure.field))) failed(failure);
            return failure;
          }}
        />
      )}
      {dialog?.type === "view" && <ViewRule rule={dialog.rule} onClose={close} />}
      {dialog?.type === "delete" && (
        <Modal title="Delete rule?" description={dialog.rule.title} icon={<Trash2 className="h-[18px] w-[18px]" />} onClose={close}>
          <p className="text-[13px] font-medium text-heading/70">
            This removes the rule{dialog.rule.status === "published" ? " and hides it from students" : ""}. This cannot be undone.
          </p>
          <div className="mt-4 flex gap-2.5">
            <button type="button" data-autofocus onClick={close} className={`${GLASS} flex-1`}>
              Cancel
            </button>
            <button
              type="button"
              disabled={busy}
              className="flex-1 rounded-xl bg-red-600 px-4 py-2.5 text-[13px] font-semibold text-white hover:bg-red-700 disabled:opacity-60"
              onClick={() => void confirmDelete(dialog.rule)}
            >
              {busy ? "Deleting..." : "Delete"}
            </button>
          </div>
        </Modal>
      )}
      <Toast toast={toast} onDismiss={dismiss} />
    </DashboardReveal>
  );
}
