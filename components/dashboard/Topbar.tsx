"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Search, Bell, X, Menu, CheckCheck, ChevronRight, BellOff } from "lucide-react";
import { useMobileNav } from "@/components/dashboard/MobileNavContext";
import { ProfileMenu } from "@/components/dashboard/ProfileMenu";
import {
  NOTIFICATIONS_HREF,
  notificationHref,
  notificationIcon,
  timeAgo,
  useNotifications,
  type NotificationItem,
} from "@/components/dashboard/notifications/shared";

const TODAY = new Date().toLocaleDateString("en-US", {
  timeZone: "Asia/Kolkata",
  weekday: "long",
  year: "numeric",
  month: "long",
  day: "numeric",
});

export function Topbar() {
  const [searchOpen, setSearchOpen] = useState(false);
  const [isScrolled, setIsScrolled] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const { notifications: loaded, markRead, markAllRead } = useNotifications();
  const notifications = loaded ?? [];
  const { toggle: toggleMobileNav } = useMobileNav();
  const router = useRouter();

  // Refs for outside-click detection
  const bellRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  const unreadCount = notifications.filter((n) => !n.read).length;

  // The bell shows a short preview; the full message opens on its own page.
  const handleNotificationClick = (notification: NotificationItem) => {
    if (!notification.read) markRead(notification.id);
    setNotificationsOpen(false);
    router.push(notificationHref(notification.id));
  };

  // Close popup when clicking/tapping outside both the bell and the panel.
  // Uses pointerdown so it fires before click, preventing any toggle race.
  useEffect(() => {
    if (!notificationsOpen) return;

    function handlePointerDown(e: PointerEvent) {
      const target = e.target as Node;
      const insideBell = bellRef.current?.contains(target) ?? false;
      const insidePanel = panelRef.current?.contains(target) ?? false;
      if (!insideBell && !insidePanel) {
        setNotificationsOpen(false);
      }
    }

    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setNotificationsOpen(false);
        bellRef.current?.focus();
      }
    };

    document.addEventListener("pointerdown", handlePointerDown, { capture: true });
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown, { capture: true });
      document.removeEventListener("keydown", handleKey);
    };
  }, [notificationsOpen]);

  // Scroll state for the topbar glass, and the progress line along its edge
  // (written straight to the DOM once a frame, so scrolling never re-renders).
  const progressRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const scrollContainer = document.getElementById("dashboard-scroll-container");
    if (!scrollContainer) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      const { scrollTop, scrollHeight, clientHeight } = scrollContainer;
      setIsScrolled(scrollTop > 0);
      const range = scrollHeight - clientHeight;
      if (progressRef.current) {
        progressRef.current.style.transform = `scaleX(${range > 0 ? Math.min(1, scrollTop / range) : 0})`;
      }
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    scrollContainer.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      scrollContainer.removeEventListener("scroll", onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, []);

  // ─── Notification Panel ────────────────────────────────────────────
  // Rendered via createPortal into document.body so it escapes every
  // parent's CSS (including liquid-glass's `position: relative`) and
  // `fixed` positioning is always relative to the real viewport.
  //
  // Positioning strategy:
  //  • Mobile (< 768px): fixed, horizontally centered via left:50% + translateX(-50%).
  //    Width is calc(100vw - 32px) — 16px safe margin on each side.
  //  • Desktop (≥ 768px): fixed, right-anchored to the bell button's right edge.
  //    Top = bell bottom + 8px gap. We use `right` = viewport-width - bellRect.right.
  const NotificationPanel = notificationsOpen ? (
    <div
      ref={panelRef}
      // ── Mobile: centered in viewport ──────────────────────────────
      // ── Desktop (md:): right-anchored below the bell ──────────────
      // We achieve both with a single element using Tailwind's responsive
      // variants. At md+, we manually nudge left via inline style below.
      className="fixed z-[9999] top-[72px] w-[calc(100vw-24px)] left-1/2 -translate-x-1/2 md:left-auto md:translate-x-0 md:w-[380px] md:top-[76px]"
      style={
        // On desktop, anchor the right edge of the panel to the right edge
        // of the bell button. We do this via inline style because we need
        // the bell's live position, which is only available at runtime.
        // On mobile the inline style is ignored — the Tailwind centering wins.
        bellRef.current && typeof window !== "undefined" && window.innerWidth >= 768
          ? {
              right:
                window.innerWidth -
                bellRef.current.getBoundingClientRect().right,
            }
          : undefined
      }
    >
      {/* The glass background is a child div so it doesn't inherit
          position:relative from liquid-glass (portal root is fixed). */}
      <div
        role="dialog"
        aria-label="Notifications"
        className="liquid-glass flex max-h-[min(520px,calc(100dvh-96px))] w-full animate-dropdownIn flex-col rounded-[22px] shadow-glass-lg"
      >
        <div className="flex items-center justify-between gap-2 px-4 pb-2 pt-3.5">
          <div className="flex items-center gap-2">
            <p className="text-[15px] font-bold text-heading">Notifications</p>
            {unreadCount > 0 && (
              <span className="rounded-full bg-primary px-2 py-0.5 text-[11px] font-bold text-white">
                {unreadCount} new
              </span>
            )}
          </div>
          {unreadCount > 0 && (
            <button
              type="button"
              onClick={markAllRead}
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[12px] font-semibold text-primary transition-colors hover:bg-primary/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary/60"
            >
              <CheckCheck className="h-3.5 w-3.5" />
              Mark all read
            </button>
          )}
        </div>

        <div className="oasys-scrollbar min-h-0 flex-1 overflow-y-auto px-2 pb-1">
          {loaded === null ? (
            <div className="flex flex-col gap-2 p-2" aria-busy="true" aria-label="Loading notifications">
              {[0, 1, 2].map((i) => (
                <div key={i} className="h-[58px] animate-pulse rounded-2xl bg-white/50" />
              ))}
            </div>
          ) : notifications.length === 0 ? (
            <div className="flex flex-col items-center gap-2 px-4 py-8 text-center">
              <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                <BellOff className="h-5 w-5" />
              </span>
              <p className="text-[13px] font-semibold text-heading">You&apos;re all caught up</p>
              <p className="text-[12px] font-medium text-heading/50">New notifications will show up here.</p>
            </div>
          ) : (
            <ul className="flex flex-col gap-1">
              {notifications.slice(0, 8).map((notification) => {
                const Icon = notificationIcon(notification.title);
                return (
                  <li key={notification.id}>
                    <button
                      type="button"
                      onClick={() => handleNotificationClick(notification)}
                      className={`group flex w-full items-start gap-3 rounded-2xl px-2.5 py-2.5 text-left transition-colors hover:bg-white/70 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary/60 ${
                        notification.read ? "" : "bg-primary/[0.06]"
                      }`}
                    >
                      <span
                        className={`relative mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                          notification.read ? "bg-heading/[0.06] text-heading/50" : "bg-primary/15 text-primary"
                        }`}
                      >
                        <Icon className="h-[17px] w-[17px]" />
                        {!notification.read && (
                          <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full border-2 border-white bg-[#F0A420]" />
                        )}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-baseline justify-between gap-2">
                          <span
                            className={`truncate text-[13px] text-heading ${notification.read ? "font-semibold" : "font-bold"}`}
                          >
                            {notification.title}
                          </span>
                          <span className="shrink-0 text-[11px] font-medium text-heading/40">
                            {timeAgo(notification.createdAt)}
                          </span>
                        </span>
                        <span className="mt-0.5 block truncate text-[12px] font-medium text-heading/55">
                          {notification.message}
                        </span>
                      </span>
                      <ChevronRight className="mt-2.5 h-4 w-4 shrink-0 text-heading/25 transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="border-t border-white/60 p-2">
          <Link
            href={NOTIFICATIONS_HREF}
            onClick={() => setNotificationsOpen(false)}
            className="flex w-full items-center justify-center gap-1.5 rounded-xl py-2.5 text-[12.5px] font-semibold text-primary transition-colors hover:bg-primary/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary/60"
          >
            View all notifications
            <ChevronRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>
    </div>
  ) : null;

  return (
    <header className="absolute inset-x-0 top-0 z-20 isolate flex h-16 w-full lg:left-[260px] lg:w-auto items-center justify-between gap-1.5 sm:gap-2 px-3.5 sm:px-4 sm:h-20 lg:px-8">
      {/* Liquid glass: page content scrolls underneath and shows through,
          frosted; it turns a little denser once the page is scrolled. */}
      <div aria-hidden data-scrolled={isScrolled} className="topbar-glass pointer-events-none absolute inset-0 z-0" />
      <div aria-hidden ref={progressRef} className="topbar-progress pointer-events-none absolute inset-x-0 bottom-0 z-[1]" />
      {/* Hamburger — mobile/tablet only (same breakpoint the Sidebar
          rail itself uses to hide), opens the existing Sidebar as a
          slide-in drawer. Not rendered at all visually at `lg` and up,
          so desktop is unaffected. */}
      <button
        type="button"
        onClick={toggleMobileNav}
        aria-label="Open navigation menu"
        className="relative z-10 liquid-glass flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/40 transition-colors hover:bg-white/55 lg:hidden"
      >
        <Menu className="h-[18px] w-[18px] text-heading/70" />
      </button>

      {/* Mobile Search - Expanded Overlay */}
      {searchOpen ? (
        <div className="relative z-10 flex flex-1 items-center gap-2 pr-2 md:hidden">
          <div className="liquid-glass flex h-10 w-full items-center gap-2 rounded-full bg-white/40 px-3.5">
            <Search className="h-4 w-4 shrink-0 text-heading/40" />
            <input
              type="text"
              placeholder="Search..."
              autoFocus
              className="w-full bg-transparent text-[13px] font-medium text-heading placeholder:text-heading/35 focus:outline-none"
            />
          </div>
          <button
            type="button"
            onClick={() => setSearchOpen(false)}
            aria-label="Close search"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/30 text-heading/60"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      ) : (
        <>
          {/* Desktop & Tablet Search Bar */}
          <div className="relative z-10 liquid-glass hidden h-11 w-full max-w-[360px] items-center gap-2.5 rounded-full bg-white/40 px-4 md:flex">
            <Search className="h-4 w-4 shrink-0 text-heading/40" />
            <input
              type="text"
              placeholder="Search..."
              className="w-full bg-transparent text-[13px] font-medium text-heading placeholder:text-heading/35 focus:outline-none"
            />
          </div>

          {/* Mobile Search Trigger Icon */}
          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            aria-label="Open search"
            className="relative z-10 liquid-glass flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/40 transition-colors hover:bg-white/55 md:hidden"
          >
            <Search className="h-[18px] w-[18px] text-heading/70" />
          </button>

          <div className="relative z-10 flex-1 md:flex-none" />

          {/* Right Action Items */}
          <div className="relative z-10 flex items-center gap-2 sm:gap-3">
            {/* Date - Hidden on Mobile & Tablet */}
            <span className="hidden whitespace-nowrap text-[13px] font-semibold text-heading/80 lg:inline">
              {TODAY}
            </span>

            {/* Notifications */}
            <div className="relative">
              <button
                ref={bellRef}
                type="button"
                aria-label={unreadCount > 0 ? `Notifications, ${unreadCount} unread` : "Notifications"}
                aria-expanded={notificationsOpen}
                aria-haspopup="dialog"
                onClick={() => setNotificationsOpen((open) => !open)}
                className="liquid-glass relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/40 transition-colors hover:bg-white/55"
              >
                <Bell className="h-[18px] w-[18px] text-heading/70" />
                {unreadCount > 0 && (
                  <span className="absolute right-0.5 top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full border border-white bg-[#F0A420] px-1 text-[9.5px] font-bold leading-none text-white">
                    {unreadCount > 9 ? "9+" : unreadCount}
                  </span>
                )}
              </button>

              {/* Portal-rendered notification panel — see NotificationPanel above */}
              {typeof window !== "undefined" &&
                createPortal(NotificationPanel, document.body)}
            </div>

            {/* User Profile */}
            <ProfileMenu />
          </div>
        </>
      )}
    </header>
  );
}