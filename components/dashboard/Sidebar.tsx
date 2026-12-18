"use client";

import { useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/cn";
import { LOGOUT_ITEM, type NavItem } from "@/lib/dashboard-nav";
import { useRoleNav } from "@/hooks/useRoleNavSections";
import { gsap, prefersReducedMotion, useGSAP } from "@/lib/gsap-plugins";
import { useLogout } from "@/hooks/useLogout";

function NavRow({
  item,
  active,
  onNavigate,
}: {
  item: NavItem;
  active: boolean;
  onNavigate?: () => void;
}) {
  const [open, setOpen] = useState(active && !!item.children);
  const pathname = usePathname();
  const Icon = item.icon;
  const hasChildren = !!item.children?.length;

  const rowContent = (
    <>
      <Icon
        className={cn(
          "h-[18px] w-[18px] shrink-0 transition-colors duration-150",
          active ? "text-[#6E42F5]" : "text-heading/60 group-hover:text-[#6E42F5]"
        )}
      />
      <span
        className={cn(
          "flex-1 truncate text-[13px] transition-colors duration-150",
          active
            ? "font-semibold text-[#6E42F5]"
            : "font-medium text-heading/70 group-hover:text-[#6E42F5]"
        )}
      >
        {item.label}
      </span>
      {hasChildren && (
        <ChevronDown
          className={cn(
            "h-3.5 w-3.5 shrink-0 transition-all duration-200",
            active ? "text-[#6E42F5]" : "text-heading/40 group-hover:text-[#6E42F5]",
            open && "rotate-180"
          )}
        />
      )}
    </>
  );

  const rowClass = cn(
    "group relative flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left transition-all duration-150",
    active
      ? "bg-[#E3D8FB]" // Image-ல் இருப்பது போன்ற சாஃப்ட் பர்பிள் Selected State
      : "hover:bg-[#E3D8FB]/35" // Distinct, lighter hover background for differentiation
  );

  if (hasChildren) {
    return (
      <div>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          data-active={active}
          className={rowClass}
          aria-expanded={open}
        >
          {rowContent}
        </button>
        <div
          className={cn(
            "grid overflow-hidden transition-all duration-200 ease-out",
            open ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"
          )}
        >
          <div className="min-h-0">
            <div className="ml-[26px] mt-1 flex flex-col gap-0.5 border-l border-[#6E42F5]/20 pl-4">
              {item.children!.map((child) => (
                <Link
                  key={child.href}
                  href={child.href}
                  onClick={onNavigate}
                  aria-current={pathname === child.href ? "page" : undefined}
                  className={cn(
                    "rounded-lg px-2.5 py-1.5 text-[12.5px] font-medium transition-colors hover:bg-[#E3D8FB]/30 hover:text-[#6E42F5]",
                    pathname === child.href ? "bg-[#E3D8FB]/45 font-semibold text-[#6E42F5]" : "text-heading/60"
                  )}
                >
                  {child.label}
                </Link>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <Link href={item.href} onClick={onNavigate} data-active={active} className={rowClass}>
      {rowContent}
    </Link>
  );
}

/**
 * The Sidebar's actual nav content — logo, role-based nav sections, and
 * the pinned Logout row. Rendered by both the fixed desktop rail
 * (`Sidebar`, below) and the mobile slide-in drawer
 * (`MobileSidebarDrawer.tsx`), so there is exactly one implementation of
 * "what the sidebar shows" for every role, reused rather than
 * duplicated. `onNavigate` is only passed by the mobile drawer, to close
 * itself after a link is clicked — the desktop rail passes nothing and
 * behaves exactly as it did before this was extracted.
 */
export function SidebarNavContent({ onNavigate }: { onNavigate?: () => void } = {}) {
  const pathname = usePathname();
  const logout = useLogout();

  // Same Sidebar nav for every role — only the nav items change, driven
  // entirely by lib/dashboard-nav.ts.
  const { sections: navSections } = useRoleNav();

  // The menu slides in once per page load. The role comes from the server, so
  // the right menu is already there on the first frame for every role.
  const navRef = useRef<HTMLElement>(null);
  const animated = useRef(false);

  useGSAP(() => {
    if (animated.current || !navSections.length || prefersReducedMotion() || !navRef.current) return;
    animated.current = true;
    gsap.fromTo(
      navRef.current.querySelectorAll("[data-nav-item]"),
      { opacity: 0, x: -14 },
      { opacity: 1, x: 0, duration: 0.4, ease: "power3.out", stagger: 0.035, clearProps: "opacity,transform" }
    );
  });

  const isActive = (item: NavItem) =>
    pathname === item.href ||
    // Role homes such as /dashboard/student are prefixes of every page, so they only match exactly.
    (!/^\/dashboard(\/[^/]+)?$/.test(item.href) && pathname.startsWith(item.href + "/")) ||
    !!item.children?.some((c) => pathname === c.href || pathname.startsWith(c.href));

  return (
    <>
      {/* Scrollable menu area — Logo + Nav only. `min-h-0` is required
          alongside `flex-1` here: without it, a flex item defaults to
          `min-height: auto`, which lets its content push the item
          taller than the space available instead of scrolling inside
          it — exactly what was pushing Logout below the fold. */}
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain no-scrollbar">
        {/* Logo */}
        <div className="flex items-center gap-2.5 px-6 pb-2 pt-2">
          <Image
            src="/assets/logo/oasys-mark.svg"
            alt="OASYS"
            width={180}
            height={180}
            priority
          />
        </div>

        {/* Nav */}
        <nav ref={navRef} className="dash-nav px-3.5 pt-1">
          {navSections.map((section, idx) => (
            <div key={section.label ?? idx} className={idx === 0 ? "mb-1" : "mt-4"}>
              {section.label && (
                <p data-nav-item className="mb-1.5 px-3 text-[10px] font-semibold uppercase tracking-[0.08em] text-heading/35">
                  {section.label}
                </p>
              )}
              <div className="flex flex-col gap-0.5">
                {section.items.map((item) => (
                  <div key={item.href} data-nav-item>
                    <NavRow item={item} active={isActive(item)} onNavigate={onNavigate} />
                  </div>
                ))}
              </div>
            </div>
          ))}
        </nav>
      </div>

      {/* Logout — outside the scrollable area above, so it's a normal
          flex sibling that always stays in view at the bottom of the
          sidebar, never part of the scrolling menu content.
          `shrink-0` stops it from ever being compressed. */}
      <div className="shrink-0 border-t border-white/40 px-3.5 py-3">
        <button
          type="button"
          onClick={() => {
            onNavigate?.();
            void logout();
          }}
          className="group flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-red-500/10"
        >
          <LOGOUT_ITEM.icon className="h-[18px] w-[18px] shrink-0 text-heading/50 group-hover:text-red-500" />

          <span className="text-[13px] font-medium text-heading/70 group-hover:text-red-500">
            {LOGOUT_ITEM.label}
          </span>
        </button>
      </div>
    </>
  );
}

export function Sidebar() {
  return (
    <aside
      className={cn(
        // `fixed inset-y-0 left-0` pins the sidebar to the viewport
        // directly — independent of any parent flex/height chain, so
        // it can never be pushed down, clipped, or overlapped by
        // dashboard content regardless of how tall that content gets.
        // `z-30` keeps it painting above the Topbar (z-20) and main
        // content in every case.
        //
        // `!fixed` (Tailwind's `!` important-modifier) is required
        // here: the shared `.liquid-glass` utility (globals.css) hard-
        // codes `position: relative` on every element that uses it,
        // which — due to CSS layer/cascade ordering — otherwise wins
        // over Tailwind's own `fixed` utility on this element. This is
        // the actual root cause of the sidebar not staying pinned to
        // the viewport. `!fixed` forces the override without touching
        // `.liquid-glass` itself, which many other components rely on
        // for its default `position: relative`.
        "liquid-glass !fixed inset-y-0 left-0 z-30 hidden w-[260px] flex-col justify-between rounded-none",
        // No overflow classes needed here anymore — the scrollable area
        // now lives INSIDE SidebarNavContent (wrapping Logo+Nav only,
        // as a `flex-1` sibling of the Logout row), so Logout is a
        // normal flex child that's never part of what scrolls. This
        // aside just needs to stay exactly viewport-height (`inset-y-0`
        // above) and clip at its own edge — `.liquid-glass`'s default
        // `overflow: hidden` already does that.
        "border-r border-white/40 bg-white/25 py-2 lg:flex" // Ungal Original Glass Background Retention
      )}
      style={{ backdropFilter: "blur(28px) saturate(180%)" }}
    >
      <SidebarNavContent />
    </aside>
  );
}