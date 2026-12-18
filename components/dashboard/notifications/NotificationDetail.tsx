"use client";

// /dashboard/notifications/[id] — one notification's full message.
import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowUpRight, BellOff, CalendarClock, ChevronRight } from "lucide-react";
import { DashboardReveal } from "@/components/dashboard/motion/DashboardMotion";
import { useDashboardRole } from "@/components/dashboard/DashboardRoleContext";
import {
  NOTIFICATIONS_HREF,
  ROLE_HOME,
  fullDateTime,
  markNotificationRead,
  notificationIcon,
  timeAgo,
  type NotificationItem,
} from "./shared";

type State = { status: "loading" } | { status: "error"; message: string; missing: boolean } | { status: "ready"; item: NotificationItem };

export function NotificationDetail({ id }: { id: string }) {
  const role = useDashboardRole();
  const [state, setState] = useState<State>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setState({ status: "loading" });
    fetch(`/api/notifications/${encodeURIComponent(id)}`, { credentials: "include", cache: "no-store" })
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (cancelled) return;
        if (!res.ok || !data.notification) {
          setState({ status: "error", message: data.message || "Could not load this notification.", missing: res.status === 404 });
          return;
        }
        const item: NotificationItem = data.notification;
        setState({ status: "ready", item });
        // Opening the full message counts as reading it.
        if (!item.read) void markNotificationRead(item.id);
      })
      .catch(() => !cancelled && setState({ status: "error", message: "Could not load this notification.", missing: false }));
    return () => {
      cancelled = true;
    };
  }, [id, attempt]);

  return (
    <DashboardReveal ready={state.status !== "loading"} className="mx-auto flex w-full max-w-3xl flex-col gap-4 pt-4 xl:gap-5 xl:pt-5">
      <div>
        <Link href={NOTIFICATIONS_HREF} className="btn btn-glass btn-sm w-fit">
          <ArrowLeft className="h-4 w-4" />
          All notifications
        </Link>
        <nav aria-label="Breadcrumb" className="mt-3 flex items-center gap-1.5 text-[12.5px] font-medium text-heading/45">
          <Link href={role ? ROLE_HOME[role] : "/dashboard"} className="hover:text-primary">
            Dashboard
          </Link>
          <ChevronRight className="h-3.5 w-3.5" aria-hidden />
          <Link href={NOTIFICATIONS_HREF} className="hover:text-primary">
            Notifications
          </Link>
          <ChevronRight className="h-3.5 w-3.5" aria-hidden />
          <span aria-current="page" className="truncate text-heading/70">
            {state.status === "ready" ? state.item.title : "Details"}
          </span>
        </nav>
      </div>

      {state.status === "loading" ? (
        <div aria-busy="true" aria-label="Loading notification" className="h-[320px] animate-pulse rounded-[24px] bg-white/50" />
      ) : state.status === "error" ? (
        <div className="sa-dashboard-card flex flex-col items-center gap-3 rounded-[24px] border border-white/60 bg-white/75 px-6 py-14 text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
            <BellOff className="h-5 w-5" />
          </span>
          <p className="text-[15px] font-semibold text-heading">{state.missing ? "Notification not found" : state.message}</p>
          <p className="max-w-sm text-[12.5px] font-medium text-heading/50">
            {state.missing ? "It may have been removed, or it belongs to another account." : "Check your connection and try again."}
          </p>
          <div className="mt-1 flex flex-wrap justify-center gap-2.5">
            {!state.missing && (
              <button type="button" onClick={() => setAttempt((n) => n + 1)} className="btn btn-primary">
                Try again
              </button>
            )}
            <Link href={NOTIFICATIONS_HREF} className="btn btn-glass">
              Back to notifications
            </Link>
          </div>
        </div>
      ) : (
        <Detail item={state.item} />
      )}
    </DashboardReveal>
  );
}

function Detail({ item }: { item: NotificationItem }) {
  const Icon = notificationIcon(item.title);
  return (
    <article className="sa-dashboard-card overflow-hidden rounded-[24px] border border-white/60 bg-white/80 shadow-glass">
      <header className="flex items-start gap-4 border-b border-heading/[0.06] bg-gradient-to-br from-primary/[0.08] via-white/40 to-transparent p-5 sm:p-7">
        <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-primary text-white shadow-lg shadow-primary/30">
          <Icon className="h-6 w-6" />
        </span>
        <div className="min-w-0 flex-1">
          {!item.read && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#F0A420]/15 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide text-[#B7770F]">
              New
            </span>
          )}
          <h1 className="mt-1.5 break-words text-[20px] font-bold leading-snug text-heading sm:text-[24px]">{item.title}</h1>
          <p className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[12.5px] font-medium text-heading/50">
            <span className="inline-flex items-start gap-1.5">
              <CalendarClock className="mt-[3px] h-3.5 w-3.5 shrink-0" aria-hidden />
              {fullDateTime(item.createdAt)}
            </span>
            <span aria-hidden>·</span>
            {timeAgo(item.createdAt)}
          </p>
        </div>
      </header>

      <div className="p-5 sm:p-7">
        <p className="whitespace-pre-wrap break-words text-[15px] font-medium leading-7 text-heading/80">{item.message}</p>

        <div className="mt-7 flex flex-col-reverse gap-2.5 border-t border-heading/[0.06] pt-5 sm:flex-row sm:justify-end">
          <Link href={NOTIFICATIONS_HREF} className="btn btn-glass">
            <ArrowLeft className="h-4 w-4" />
            Back to notifications
          </Link>
          {item.href && (
            <Link href={item.href} className="btn btn-primary">
              Open related page
              <ArrowUpRight className="h-4 w-4" />
            </Link>
          )}
        </div>
      </div>
    </article>
  );
}
