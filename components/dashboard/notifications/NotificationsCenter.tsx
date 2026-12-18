"use client";

// /dashboard/notifications — every notification, grouped by day. Each one opens
// its full message on /dashboard/notifications/[id].
import { useMemo, useState } from "react";
import Link from "next/link";
import { BellOff, CheckCheck, ChevronRight } from "lucide-react";
import { DashboardReveal } from "@/components/dashboard/motion/DashboardMotion";
import { useDashboardRole } from "@/components/dashboard/DashboardRoleContext";
import { LoadError } from "@/components/dashboard/content/rules/RulesParts";
import { cn } from "@/lib/cn";
import {
  ROLE_HOME,
  dayLabel,
  notificationHref,
  notificationIcon,
  timeAgo,
  useNotifications,
  type NotificationItem,
} from "./shared";

type Filter = "all" | "unread";

export function NotificationsCenter() {
  const role = useDashboardRole();
  const { notifications, error, reload, markAllRead } = useNotifications();
  const [filter, setFilter] = useState<Filter>("all");

  const unread = notifications?.filter((n) => !n.read).length ?? 0;
  const groups = useMemo(() => {
    const shown = (notifications ?? []).filter((n) => filter === "all" || !n.read);
    const map = new Map<string, NotificationItem[]>();
    for (const n of shown) {
      const label = dayLabel(n.createdAt);
      map.set(label, [...(map.get(label) ?? []), n]);
    }
    return [...map.entries()];
  }, [notifications, filter]);

  return (
    <DashboardReveal
      ready={notifications !== null || error !== null}
      className="mx-auto flex w-full max-w-3xl flex-col gap-4 pt-4 xl:gap-5 xl:pt-5"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-[22px] font-semibold text-heading xl:text-[28px]">Notifications</h1>
          <p className="mt-1 text-[13px] font-medium text-heading/55">
            {unread > 0 ? `You have ${unread} unread ${unread === 1 ? "notification" : "notifications"}.` : "You're all caught up."}
          </p>
          <nav aria-label="Breadcrumb" className="mt-1.5 flex items-center gap-1.5 text-[12.5px] font-medium text-heading/45">
            <Link href={role ? ROLE_HOME[role] : "/dashboard"} className="hover:text-primary">
              Dashboard
            </Link>
            <ChevronRight className="h-3.5 w-3.5" aria-hidden />
            <span aria-current="page" className="text-heading/70">
              Notifications
            </span>
          </nav>
        </div>
        {unread > 0 && (
          <button type="button" onClick={markAllRead} className="btn btn-glass btn-sm self-start sm:self-auto">
            <CheckCheck className="h-4 w-4" />
            Mark all as read
          </button>
        )}
      </div>

      <div role="tablist" aria-label="Filter notifications" className="flex w-fit gap-1 rounded-2xl border border-white/70 bg-white/60 p-1">
        {(["all", "unread"] as const).map((id) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={filter === id}
            onClick={() => setFilter(id)}
            className={cn(
              "rounded-xl px-4 py-1.5 text-[12.5px] font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary/60",
              filter === id ? "bg-primary text-white shadow-md shadow-primary/30" : "text-heading/60 hover:text-primary"
            )}
          >
            {id === "all" ? "All" : `Unread${unread ? ` (${unread})` : ""}`}
          </button>
        ))}
      </div>

      {error && !notifications ? (
        <LoadError message={error} onRetry={() => void reload()} />
      ) : !notifications ? (
        <div aria-busy="true" aria-label="Loading notifications" className="flex flex-col gap-2.5">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-[84px] animate-pulse rounded-[20px] bg-white/50" />
          ))}
        </div>
      ) : groups.length === 0 ? (
        <div className="sa-dashboard-card flex flex-col items-center gap-2 rounded-[22px] border border-white/60 bg-white/70 px-6 py-14 text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
            <BellOff className="h-5 w-5" />
          </span>
          <p className="text-[15px] font-semibold text-heading">
            {filter === "unread" ? "No unread notifications" : "No notifications yet"}
          </p>
          <p className="text-[12.5px] font-medium text-heading/50">New updates from your hostel will appear here.</p>
        </div>
      ) : (
        groups.map(([label, items]) => (
          <section key={label} aria-label={label} className="flex flex-col gap-2.5">
            <h2 className="px-1 text-[12px] font-bold uppercase tracking-wide text-heading/45">{label}</h2>
            <ul data-rows className="flex flex-col gap-2.5">
              {items.map((n) => (
                <li key={n.id}>
                  <NotificationRow notification={n} />
                </li>
              ))}
            </ul>
          </section>
        ))
      )}
    </DashboardReveal>
  );
}

function NotificationRow({ notification: n }: { notification: NotificationItem }) {
  const Icon = notificationIcon(n.title);
  return (
    <Link
      href={notificationHref(n.id)}
      className={cn(
        "sa-dashboard-card group flex items-start gap-3.5 rounded-[20px] border p-4 transition-[transform,box-shadow,border-color] duration-200 hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-glass focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary/60",
        n.read ? "border-white/60 bg-white/60" : "border-primary/20 bg-white/85"
      )}
    >
      <span
        className={cn(
          "relative flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl",
          n.read ? "bg-heading/[0.06] text-heading/50" : "bg-primary/15 text-primary"
        )}
      >
        <Icon className="h-5 w-5" />
        {!n.read && <span className="absolute -right-0.5 -top-0.5 h-3 w-3 rounded-full border-2 border-white bg-[#F0A420]" />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline justify-between gap-3">
          <span className={cn("truncate text-[14px] text-heading", n.read ? "font-semibold" : "font-bold")}>{n.title}</span>
          <span className="shrink-0 text-[11.5px] font-medium text-heading/40">{timeAgo(n.createdAt)}</span>
        </span>
        <span className="mt-1 line-clamp-2 text-[12.5px] font-medium leading-relaxed text-heading/60">{n.message}</span>
      </span>
      <ChevronRight className="mt-3 h-4 w-4 shrink-0 text-heading/25 transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
    </Link>
  );
}
