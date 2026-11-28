import { type KeyboardEvent, type ReactNode, useEffect, useId, useRef, useState } from "react";
import { Link } from "react-router";

export type MenuItem =
  | { kind: "link"; label: ReactNode; to: string; current?: boolean }
  | { kind: "action"; label: ReactNode; onSelect: () => void; tone?: "danger" }
  | { kind: "heading"; label: ReactNode };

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
}: {
  button: ReactNode;
  label: string;
  items: MenuItem[];
  align?: "start" | "end";
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const menuId = useId();

  const focusable = () => Array.from(root.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []);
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
    root.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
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
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      move(1);
    } else if (e.key === "ArrowUp") {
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

  const itemClass = "flex w-full items-center gap-2 rounded px-2.5 py-1.5 text-left text-sm hover:bg-subtle";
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
        className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-sm hover:bg-subtle"
      >
        {/* The visible text stays part of the name (WCAG 2.5.3). */}
        <span className="sr-only">{label}: </span>
        {button}
      </button>
      {open ? (
        <div
          id={menuId}
          role="menu"
          aria-label={label}
          className={`absolute z-20 mt-1 min-w-56 rounded-lg border border-line bg-surface p-1 shadow-lg ${
            align === "end" ? "right-0" : "left-0"
          }`}
        >
          {items.map((item, i) => {
            if (item.kind === "heading") {
              return (
                <div key={i} role="presentation" className="px-2.5 pt-2 pb-1 text-xs text-muted">
                  {item.label}
                </div>
              );
            }
            if (item.kind === "link") {
              return (
                <Link
                  key={i}
                  role="menuitem"
                  tabIndex={-1}
                  to={item.to}
                  aria-current={item.current ? "page" : undefined}
                  onClick={() => {
                    close(false);
                  }}
                  className={`${itemClass} ${item.current ? "font-medium" : ""}`}
                >
                  {item.label}
                </Link>
              );
            }
            return (
              <button
                key={i}
                type="button"
                role="menuitem"
                tabIndex={-1}
                onClick={() => {
                  close(true);
                  item.onSelect();
                }}
                className={`${itemClass} ${item.tone === "danger" ? "text-danger" : ""}`}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
