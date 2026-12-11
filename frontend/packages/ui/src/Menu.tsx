import {
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { Link } from "react-router";

import { useSlidingIndicator } from "./motion";
import { Presence, useLeaving } from "./Presence";

export type MenuItem =
  | { kind: "link"; label: ReactNode; to: string; current?: boolean; external?: boolean }
  | {
      kind: "action";
      label: ReactNode;
      onSelect: () => void;
      tone?: "danger";
      checked?: boolean;
      disabled?: boolean;
    }
  | {
      kind: "segmented";
      label: string;
      /** With an icon, the label is only its name (tooltip, screen readers). */
      options: { value: string; label: string; icon?: ReactNode }[];
      value: string;
      onChange: (value: string) => void;
    }
  | { kind: "heading"; label: ReactNode }
  | { kind: "separator" };

/** One choice of a few, side by side; choosing keeps the menu open. */
function Segmented({ item }: { item: Extract<MenuItem, { kind: "segmented" }> }) {
  const root = useRef<HTMLDivElement>(null);
  useSlidingIndicator(root);
  return (
    <div className="px-2.5 pt-2 pb-1.5">
      <div className="mb-1.5 text-xs text-muted" aria-hidden="true">
        {item.label}
      </div>
      <div ref={root} role="group" aria-label={item.label} className="flex rounded-md bg-raised p-0.5">
        {item.options.map((o) => {
          const selected = o.value === item.value;
          return (
            <button
              key={o.value}
              type="button"
              role="menuitemradio"
              aria-checked={selected}
              title={o.icon ? o.label : undefined}
              tabIndex={-1}
              onClick={() => {
                item.onChange(o.value);
              }}
              className={`relative inline-flex h-7 flex-1 items-center justify-center rounded-sm text-sm transition-colors ${
                selected ? "font-medium text-fg" : "text-secondary hover:text-fg"
              }`}
            >
              {selected ? (
                <span
                  data-indicator
                  aria-hidden="true"
                  className="absolute inset-0 rounded-sm border border-line-strong bg-surface"
                />
              ) : null}
              <span className="relative">
                {o.icon}
                <span className={o.icon ? "sr-only" : undefined}>{o.label}</span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

const gap = 4;

/**
 * Places an open menu next to its button, inside the window: below unless
 * only above fits (or side is "top"), its end or start edge lined up with
 * the button's. Set through the CSSOM, which the CSP allows.
 */
function placeMenu(layer: HTMLElement, trigger: HTMLElement, align: "start" | "end", side: "top" | "bottom") {
  const t = trigger.getBoundingClientRect();
  const { offsetWidth: width, offsetHeight: height } = layer;
  const below = t.bottom + gap;
  const above = t.top - gap - height;
  const fitsBelow = below + height <= innerHeight - 8;
  const top = side === "top" ? (above >= 8 ? above : below) : fitsBelow || above < 8 ? below : above;
  const left = align === "end" ? t.right - width : t.left;
  layer.style.top = `${top}px`;
  layer.style.left = `${Math.min(Math.max(left, 8), innerWidth - width - 8)}px`;
}

/**
 * The floating list of a menu, with its entrance and exit. It lives on the
 * top layer (a manual popover), so a table's scroll container or a panel's
 * overflow never clips it; it stays inside the menu's element in the DOM,
 * so keyboard handling and outside clicks work as before.
 */
function MenuLayer({
  id,
  label,
  className,
  trigger,
  align,
  side,
  children,
}: {
  id: string;
  label: string;
  className: string;
  trigger: RefObject<HTMLButtonElement | null>;
  align: "start" | "end";
  side: "top" | "bottom";
  children: ReactNode;
}) {
  const leaving = useLeaving();
  const layer = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = layer.current;
    const button = trigger.current;
    if (!el || !button) return;
    // The layer mounts on opening and unmounts after closing, so it is
    // shown exactly once per opening.
    el.showPopover();
    const reposition = () => {
      placeMenu(el, button, align, side);
    };
    reposition();
    addEventListener("resize", reposition);
    addEventListener("scroll", reposition, true);
    return () => {
      removeEventListener("resize", reposition);
      removeEventListener("scroll", reposition, true);
    };
  }, [trigger, align, side]);
  return (
    <div
      ref={layer}
      id={id}
      role="menu"
      aria-label={label}
      popover="manual"
      inert={leaving}
      className={`fixed inset-auto m-0 rounded-lg border border-line bg-surface p-1 text-fg shadow-float ${
        leaving ? "animate-pop-out" : "animate-pop-in"
      } ${className}`}
    >
      {children}
    </div>
  );
}

/**
 * A dropdown menu (menu button pattern): Enter, Space or ArrowDown opens it
 * on the first item, arrows and Home/End move, Escape and Tab close it and
 * focus returns to the button.
 */
export function Menu({
  button,
  label,
  items,
  align = "end",
  side = "bottom",
  buttonClassName = "inline-flex h-8 items-center gap-2 rounded-md px-2 text-sm text-fg transition-colors duration-150 hover:bg-hover",
  menuClassName = "min-w-56",
  iconButton = false,
}: {
  button: ReactNode;
  label: string;
  items: MenuItem[];
  align?: "start" | "end";
  /** Opens above the button (for menus at the bottom of the sidebar). */
  side?: "bottom" | "top";
  buttonClassName?: string;
  menuClassName?: string;
  /** The button shows only an icon, so label is its whole name. */
  iconButton?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const menuId = useId();

  const focusable = () =>
    Array.from(
      root.current?.querySelectorAll<HTMLElement>('[role="menuitem"], [role="menuitemradio"]') ?? [],
    );
  const move = (delta: number | "first" | "last") => {
    const list = focusable();
    if (list.length === 0) return;
    const at = list.indexOf(document.activeElement as HTMLElement);
    const next =
      delta === "first" ? 0 : delta === "last" ? list.length - 1 : (at + delta + list.length) % list.length;
    list[next]?.focus();
  };

  useEffect(() => {
    if (!open) return;
    root.current?.querySelector<HTMLElement>('[role="menuitem"], [role="menuitemradio"]')?.focus();
    const onDown = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => {
      document.removeEventListener("mousedown", onDown);
    };
  }, [open]);

  const close = (refocus: boolean) => {
    setOpen(false);
    if (refocus) trigger.current?.focus();
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (!open) return;
    if (e.key === "Escape") {
      e.preventDefault();
      close(true);
    } else if (e.key === "ArrowDown" || e.key === "ArrowRight") {
      e.preventDefault();
      move(1);
    } else if (e.key === "ArrowUp" || e.key === "ArrowLeft") {
      e.preventDefault();
      move(-1);
    } else if (e.key === "Home") {
      e.preventDefault();
      move("first");
    } else if (e.key === "End") {
      e.preventDefault();
      move("last");
    } else if (e.key === "Tab") {
      close(false);
    }
  };

  const itemClass =
    "flex h-8 w-full items-center gap-2 rounded-md px-2.5 text-left text-sm transition-colors duration-150 hover:bg-hover focus-visible:bg-hover";
  // One text color per item, so a danger item never loses to the default.
  const tone = (danger: boolean) =>
    danger ? "text-bad" : "text-secondary hover:text-fg focus-visible:text-fg";
  return (
    <div ref={root} className="relative" onKeyDown={onKeyDown}>
      <button
        ref={trigger}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => {
          setOpen((o) => !o);
        }}
        onKeyDown={(e) => {
          if (!open && e.key === "ArrowDown") {
            e.preventDefault();
            setOpen(true);
          }
        }}
        className={buttonClassName}
      >
        {/* The visible text stays part of the name (WCAG 2.5.3). */}
        <span className="sr-only">{iconButton ? label : `${label}: `}</span>
        {button}
      </button>
      <Presence>
        {open ? (
          <MenuLayer
            id={menuId}
            label={label}
            trigger={trigger}
            align={align}
            side={side}
            className={`${menuClassName} ${
              side === "top"
                ? align === "end"
                  ? "origin-bottom-right"
                  : "origin-bottom-left"
                : align === "end"
                  ? "origin-top-right"
                  : "origin-top-left"
            }`}
          >
            {items.map((item, i) => {
              if (item.kind === "heading") {
                return (
                  <div key={i} role="presentation" className="truncate px-2.5 pt-2 pb-1 text-xs text-muted">
                    {item.label}
                  </div>
                );
              }
              if (item.kind === "segmented") return <Segmented key={i} item={item} />;
              if (item.kind === "separator") {
                return <div key={i} role="separator" className="my-1 h-px bg-line" />;
              }
              if (item.kind === "link") {
                const linkProps = {
                  role: "menuitem",
                  tabIndex: -1,
                  onClick: () => {
                    close(false);
                  },
                  className: `${itemClass} ${item.current ? "bg-hover text-fg" : tone(false)}`,
                } as const;
                return item.external ? (
                  <a key={i} href={item.to} target="_blank" rel="noreferrer" {...linkProps}>
                    {item.label}
                  </a>
                ) : (
                  <Link key={i} to={item.to} aria-current={item.current ? "page" : undefined} {...linkProps}>
                    {item.label}
                  </Link>
                );
              }
              return (
                <button
                  key={i}
                  type="button"
                  role={item.checked === undefined ? "menuitem" : "menuitemradio"}
                  aria-checked={item.checked}
                  aria-disabled={item.disabled ? true : undefined}
                  tabIndex={-1}
                  onClick={() => {
                    if (item.disabled) return;
                    close(true);
                    item.onSelect();
                  }}
                  className={`${itemClass} ${tone(item.tone === "danger")} ${
                    item.disabled ? "opacity-50" : ""
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </MenuLayer>
        ) : null}
      </Presence>
    </div>
  );
}
