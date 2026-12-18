"use client";

// MobileSidebarDrawer.tsx
// The Sidebar as a slide-in drawer on mobile/tablet (below `lg`). It renders
// the exact same SidebarNavContent (Sidebar.tsx) as the desktop rail, inside a
// floating liquid-glass panel opened from the Topbar's hamburger button.
import { useEffect, useRef } from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/cn";
import { SidebarNavContent } from "@/components/dashboard/Sidebar";
import { useMobileNav } from "@/components/dashboard/MobileNavContext";

export function MobileSidebarDrawer() {
  const { isOpen, close } = useMobileNav();
  const panelRef = useRef<HTMLElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!isOpen) return;

    // Each menu row slides in a little after the one above it.
    panelRef.current?.querySelectorAll<HTMLElement>("[data-nav-item]").forEach((el, i) => {
      el.style.setProperty("--i", String(Math.min(i, 14)));
    });
    closeRef.current?.focus({ preventScroll: true });

    // The page behind must not scroll while the drawer is open.
    const scroller = document.getElementById("dashboard-scroll-container");
    const previous = scroller?.style.overflow ?? "";
    if (scroller) scroller.style.overflow = "hidden";

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      if (scroller) scroller.style.overflow = previous;
    };
  }, [isOpen, close]);

  return (
    <div
      className={cn("fixed inset-0 z-50 lg:hidden", isOpen ? "pointer-events-auto" : "pointer-events-none")}
      aria-hidden={!isOpen}
      inert={!isOpen}
    >
      {/* Backdrop: a soft lavender veil; tapping it closes the drawer */}
      <div
        onClick={close}
        aria-hidden
        className={cn(
          "absolute inset-0 bg-[#1e0b4b]/30 backdrop-blur-[3px] transition-opacity duration-300 motion-reduce:transition-none",
          isOpen ? "opacity-100" : "opacity-0"
        )}
      />

      <aside
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label="Navigation menu"
        data-open={isOpen}
        className={cn(
          "glass-drawer absolute bottom-[max(12px,env(safe-area-inset-bottom))] left-3 top-[max(12px,env(safe-area-inset-top))]",
          "flex w-[284px] max-w-[calc(100vw-48px)] flex-col justify-between overflow-hidden rounded-[28px] py-3",
          "transition-[transform,opacity] duration-[420ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none",
          isOpen ? "translate-x-0 scale-100 opacity-100" : "-translate-x-[110%] scale-[0.96] opacity-0"
        )}
      >
        {/* Light that the glass bends: two soft violet glows behind the menu */}
        <span aria-hidden className="pointer-events-none absolute -left-16 top-24 -z-10 h-48 w-48 rounded-full bg-[#8b5cf6]/25 blur-3xl" />
        <span aria-hidden className="pointer-events-none absolute -right-12 bottom-24 -z-10 h-40 w-40 rounded-full bg-[#f0a420]/15 blur-3xl" />

        <button
          ref={closeRef}
          type="button"
          onClick={close}
          aria-label="Close navigation menu"
          className="glass-drawer-close absolute right-3 top-3 z-10 flex h-9 w-9 items-center justify-center rounded-full text-heading/70 transition-[transform,color] duration-200 hover:rotate-90 hover:text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary/60 active:scale-90"
        >
          <X className="h-4 w-4" />
        </button>

        {/* Any nav link (sub-items and Logout included) closes the drawer. */}
        <SidebarNavContent onNavigate={close} />
      </aside>
    </div>
  );
}
