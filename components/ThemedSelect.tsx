"use client";

// ThemedSelect.tsx — a drop-in replacement for the native <select> that looks
// like the rest of the app (glass trigger, lavender listbox, check mark),
// instead of the browser's own grey dropdown.
//
// It keeps a real, visually hidden <select> underneath, so it accepts exactly
// the same props and <option> children as a native select:
//   - react-hook-form's `register(...)` (ref, name, onChange, onBlur) works as is;
//   - controlled `value` + `onChange(e)` work as is (`e.target` is the select);
//   - form reset / setValue are picked up, because writes to `select.value`
//     are observed.
// The visible part is a button (role="combobox") and a listbox rendered in a
// portal, so cards with `overflow: hidden` and modals never clip it.
import {
  forwardRef,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type SelectHTMLAttributes,
} from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown } from "lucide-react";
import { cn } from "@/lib/cn";

interface Option {
  value: string;
  label: string;
  disabled: boolean;
}

export type SelectProps = SelectHTMLAttributes<HTMLSelectElement>;

const VALUE = typeof window === "undefined" ? undefined : Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value");
const PANEL_MAX_HEIGHT = 264;
const GAP = 6;

function readOptions(select: HTMLSelectElement): Option[] {
  return Array.from(select.options).map((o) => ({ value: o.value, label: o.text, disabled: o.disabled }));
}

const sameOptions = (a: Option[], b: Option[]) =>
  a.length === b.length && a.every((o, i) => o.value === b[i]!.value && o.label === b[i]!.label && o.disabled === b[i]!.disabled);

export const Select = forwardRef<HTMLSelectElement, SelectProps>(function Select(
  { className, id, style, disabled, children, "aria-label": ariaLabel, "aria-labelledby": ariaLabelledBy, "aria-invalid": ariaInvalid, title, ...rest },
  forwardedRef
) {
  const selectRef = useRef<HTMLSelectElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const listId = useId();

  const [options, setOptions] = useState<Option[]>([]);
  const [current, setCurrent] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [place, setPlace] = useState<{ top: number; left: number; width: number; maxHeight: number; above: boolean } | null>(null);
  const typed = useRef({ text: "", at: 0 });

  const sync = useCallback(() => {
    const select = selectRef.current;
    if (!select) return;
    const next = readOptions(select);
    setOptions((prev) => (sameOptions(prev, next) ? prev : next));
    setCurrent(VALUE?.get?.call(select) ?? select.value);
  }, []);

  // Pick up option or value changes after every render (controlled selects).
  useLayoutEffect(sync);

  const setRefs = useCallback(
    (node: HTMLSelectElement | null) => {
      selectRef.current = node;
      if (typeof forwardedRef === "function") forwardedRef(node);
      else if (forwardedRef) forwardedRef.current = node;
      if (!node || !VALUE) return;
      // Programmatic writes (react-hook-form reset / setValue) do not fire events.
      Object.defineProperty(node, "value", {
        configurable: true,
        get: () => VALUE.get!.call(node),
        set: (v: string) => {
          VALUE.set!.call(node, v);
          queueMicrotask(sync);
        },
      });
      // react-hook-form focuses the first invalid field: move that to the visible button.
      node.focus = () => triggerRef.current?.focus();
    },
    [forwardedRef, sync]
  );

  const selectedIndex = options.findIndex((o) => o.value === current);
  const selected = selectedIndex >= 0 ? options[selectedIndex] : options[0];

  const choose = (index: number) => {
    const option = options[index];
    const select = selectRef.current;
    if (!option || option.disabled || !select) return;
    setOpen(false);
    triggerRef.current?.focus();
    if (option.value === current) return;
    VALUE?.set?.call(select, option.value);
    setCurrent(option.value);
    select.dispatchEvent(new Event("input", { bubbles: true }));
    select.dispatchEvent(new Event("change", { bubbles: true }));
  };

  const position = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const r = trigger.getBoundingClientRect();
    const below = window.innerHeight - r.bottom - GAP - 8;
    const aboveSpace = r.top - GAP - 8;
    const above = below < Math.min(PANEL_MAX_HEIGHT, 160) && aboveSpace > below;
    const maxHeight = Math.max(120, Math.min(PANEL_MAX_HEIGHT, above ? aboveSpace : below));
    const width = Math.min(Math.max(r.width, 180), window.innerWidth - 16);
    const left = Math.min(Math.max(8, r.left), window.innerWidth - width - 8);
    setPlace({ top: above ? r.top - GAP : r.bottom + GAP, left, width, maxHeight, above });
  }, []);

  const openList = (startAt?: number) => {
    if (disabled || options.length === 0) return;
    sync();
    position();
    setActive(startAt ?? (selectedIndex >= 0 ? selectedIndex : 0));
    setOpen(true);
  };

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (triggerRef.current?.contains(target) || panelRef.current?.contains(target)) return;
      setOpen(false);
    };
    window.addEventListener("scroll", position, { passive: true, capture: true });
    window.addEventListener("resize", position, { passive: true });
    document.addEventListener("pointerdown", onPointerDown, { capture: true });
    return () => {
      window.removeEventListener("scroll", position, { capture: true });
      window.removeEventListener("resize", position);
      document.removeEventListener("pointerdown", onPointerDown, { capture: true });
    };
  }, [open, position]);

  // Keep the highlighted option in view.
  useEffect(() => {
    if (!open || active < 0) return;
    panelRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [open, active]);

  const step = (from: number, dir: 1 | -1) => {
    for (let i = from + dir; i >= 0 && i < options.length; i += dir) if (!options[i]!.disabled) return i;
    return from;
  };

  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (disabled) return;
    const key = e.key;
    if (!open) {
      if (["ArrowDown", "ArrowUp", "Enter", " "].includes(key)) {
        e.preventDefault();
        openList();
      }
      return;
    }
    if (key === "Escape" || key === "Tab") {
      if (key === "Escape") e.preventDefault();
      setOpen(false);
    } else if (key === "ArrowDown" || key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => step(i, key === "ArrowDown" ? 1 : -1));
    } else if (key === "Home" || key === "End") {
      e.preventDefault();
      setActive(key === "Home" ? step(-1, 1) : step(options.length, -1));
    } else if (key === "Enter" || key === " ") {
      e.preventDefault();
      choose(active);
    } else if (key.length === 1) {
      // Type-ahead: jump to the first option starting with the typed letters.
      const now = Date.now();
      typed.current = { text: (now - typed.current.at < 700 ? typed.current.text : "") + key.toLowerCase(), at: now };
      const match = options.findIndex((o) => !o.disabled && o.label.toLowerCase().startsWith(typed.current.text));
      if (match >= 0) setActive(match);
    }
  };

  const notifyBlur = () => {
    if (!open) selectRef.current?.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
  };

  const panel =
    open && place
      ? createPortal(
          <div
            ref={panelRef}
            id={listId}
            role="listbox"
            aria-label={ariaLabel}
            style={{
              position: "fixed",
              left: place.left,
              width: place.width,
              maxHeight: place.maxHeight,
              zIndex: 99999,
              ...(place.above ? { bottom: window.innerHeight - place.top } : { top: place.top }),
            }}
            className={cn(
              "overflow-y-auto overscroll-contain rounded-2xl border border-white/70 p-1.5",
              "bg-white/85 shadow-[0_18px_44px_-14px_rgba(76,29,149,0.38)] backdrop-blur-[24px] [-webkit-backdrop-filter:blur(24px)]",
              "oasys-scrollbar animate-dropdownIn",
              place.above ? "origin-bottom" : "origin-top"
            )}
          >
            {options.map((o, i) => {
              const isSelected = o.value === selected?.value;
              return (
                <div
                  key={`${o.value}-${i}`}
                  data-index={i}
                  role="option"
                  aria-selected={isSelected}
                  aria-disabled={o.disabled || undefined}
                  onPointerEnter={() => !o.disabled && setActive(i)}
                  onPointerDown={(e) => e.preventDefault()}
                  onClick={() => choose(i)}
                  className={cn(
                    "flex min-h-[38px] cursor-pointer select-none items-center gap-2 rounded-xl px-3 py-2 text-[12.5px] transition-colors duration-150",
                    o.disabled && "cursor-not-allowed opacity-40",
                    isSelected ? "font-semibold text-primary" : "font-medium text-heading/80",
                    i === active && !o.disabled && (isSelected ? "bg-primary/[0.12]" : "bg-[#E3D8FB]/55 text-heading"),
                    i !== active && isSelected && "bg-primary/[0.07]"
                  )}
                >
                  <span className="min-w-0 flex-1 break-words">{o.label}</span>
                  {isSelected && <Check className="h-4 w-4 shrink-0 text-primary" aria-hidden />}
                </div>
              );
            })}
          </div>,
          document.body
        )
      : null;

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        id={id}
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-label={ariaLabel}
        aria-labelledby={ariaLabelledBy}
        aria-invalid={ariaInvalid}
        title={title}
        disabled={disabled}
        style={style}
        onClick={() => (open ? setOpen(false) : openList())}
        onKeyDown={onKeyDown}
        onBlur={notifyBlur}
        className={cn(
          "inline-flex items-center gap-2 text-left disabled:cursor-not-allowed",
          className,
          "cursor-pointer"
        )}
      >
        {/* Every label sits in the same grid cell (invisible but sized), so the
            button is as wide as its longest option, like a native select. */}
        <span className="grid min-w-0 flex-1">
          {options.map((o, i) => (
            <span key={`${o.value}-${i}`} aria-hidden className="invisible col-start-1 row-start-1 h-0 truncate">
              {o.label}
            </span>
          ))}
          <span className="col-start-1 row-start-1 truncate">{selected?.label ?? "\u00a0"}</span>
        </span>
        <ChevronDown
          aria-hidden
          className={cn("h-4 w-4 shrink-0 opacity-55 transition-transform duration-200", open && "rotate-180 text-primary opacity-100")}
        />
      </button>
      <select
        ref={setRefs}
        disabled={disabled}
        aria-hidden
        tabIndex={-1}
        className="sr-only"
        onChange={(e) => {
          rest.onChange?.(e);
          sync();
        }}
        {...Object.fromEntries(Object.entries(rest).filter(([k]) => k !== "onChange"))}
      >
        {children}
      </select>
      {panel}
    </>
  );
});
