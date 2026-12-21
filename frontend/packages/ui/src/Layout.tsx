import { Lock } from "lucide-react";
import { type ReactNode, type TdHTMLAttributes, type ThHTMLAttributes, useLayoutEffect, useRef } from "react";

import { Icon } from "./Icon";

/**
 * The top of every page: the title, one line saying what the page is for,
 * and its primary action on the right.
 */
export function PageHeader({
  title,
  description,
  actions,
  meta,
  titleAs: Title = "h1",
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  /** A status or figures shown next to the title. */
  meta?: ReactNode;
  /** "p" where the page is only a picture of the dashboard, so it adds no heading of its own. */
  titleAs?: "h1" | "p";
}) {
  return (
    <header className="nook-glow mb-8 flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
      {/* At least 18rem before the actions wrap below, so on a phone the
          description keeps the full width instead of a narrow column. */}
      <div className="min-w-0 flex-[1_1_18rem]">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <Title className="text-2xl font-semibold tracking-title text-fg">{title}</Title>
          {meta}
        </div>
        {description ? (
          <div className="mt-1.5 max-w-[70ch] text-base text-secondary">{description}</div>
        ) : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </header>
  );
}

/** A bordered panel with an optional heading row. */
export function Panel({
  title,
  help,
  description,
  actions,
  children,
  tone = "default",
  flush = false,
  titleAs: Title = "h2",
}: {
  title?: ReactNode;
  /** An info button (Help) next to the title. */
  help?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  tone?: "default" | "danger";
  /** Content touches the panel's edges (tables, lists). */
  flush?: boolean;
  /** "p" in a picture of the dashboard, as for PageHeader. */
  titleAs?: "h2" | "p";
}) {
  return (
    <section
      className={`nook-panel animate-fade-in overflow-hidden rounded-lg border bg-surface shadow-card ${tone === "danger" ? "border-bad/40" : "border-line"}`}
    >
      {title || actions ? (
        <header className="flex flex-wrap items-start justify-between gap-3 border-b border-line px-5 py-3.5">
          <div className="min-w-0">
            {title ? (
              <div className="flex items-center gap-1">
                <Title className="text-sm font-semibold text-fg">{title}</Title>
                {help}
              </div>
            ) : null}
            {description ? <div className="mt-0.5 text-sm text-secondary">{description}</div> : null}
          </div>
          {actions ? <div className="flex items-center gap-2">{actions}</div> : null}
        </header>
      ) : null}
      <div className={flush ? "" : "px-5 py-5"}>{children}</div>
    </section>
  );
}

/** Label and value pairs in a grid. */
export function Details({ items, columns = 3 }: { items: [ReactNode, ReactNode][]; columns?: 2 | 3 | 4 }) {
  const grid = {
    2: "sm:grid-cols-2",
    3: "sm:grid-cols-2 lg:grid-cols-3",
    4: "sm:grid-cols-2 lg:grid-cols-4",
  }[columns];
  return (
    <dl className={`grid grid-cols-1 gap-x-8 gap-y-5 ${grid}`}>
      {items.map(([label, value], i) => (
        <div key={i} className="min-w-0">
          <dt className="text-sm text-muted">{label}</dt>
          <dd className="mt-1 truncate text-base text-fg">
            {value ?? <span className="text-muted">None</span>}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** Why controls are disabled for the viewer's role. */
export function RoleNotice({ children }: { children: ReactNode }) {
  return (
    <p className="flex items-center gap-2 text-sm text-secondary">
      <Icon icon={Lock} className="text-muted" />
      {children}
    </p>
  );
}

/**
 * A table in its own border, or flush inside a Panel. On phones its rows
 * stack as labelled lines (tables.css): every cell is given its column's
 * heading as data-label. With stack={false} it keeps its columns and
 * scrolls sideways (never up and down: it grows with the page). It is
 * positioned, so text hidden for screen readers in its cells scrolls with
 * it instead of widening the page.
 */
export function Table({
  children,
  label,
  flush = false,
  stack = true,
}: {
  children: ReactNode;
  label: string;
  flush?: boolean;
  stack?: boolean;
}) {
  const table = useRef<HTMLTableElement>(null);
  // Runs after every render, so rows added later are labelled too.
  useLayoutEffect(() => {
    const el = table.current;
    if (!el || !stack) return;
    // A heading only for screen readers ("Actions") labels nothing on screen.
    const heads = Array.from(el.querySelectorAll("thead th"), (th) => {
      const text = th.textContent.trim();
      return th.querySelector(".sr-only")?.textContent.trim() === text ? "" : text;
    });
    for (const row of el.querySelectorAll<HTMLTableRowElement>(":scope > tbody > tr")) {
      Array.from(row.cells).forEach((cell, i) => {
        const label = heads[i] ?? "";
        if (cell.dataset["label"] !== label) cell.dataset["label"] = label;
      });
    }
  });
  return (
    // overflow-x: auto would make overflow-y auto as well, and a subpixel
    // of height (or a row fading in) would then show a vertical scrollbar.
    <div
      className={`relative overflow-x-auto overflow-y-hidden ${flush ? "" : "nook-panel rounded-lg border border-line bg-surface shadow-card"}`}
    >
      <table
        ref={table}
        className={`nook-stagger w-full border-collapse text-left text-sm tabular-nums ${stack ? "nook-stack" : ""}`}
        aria-label={label}
      >
        {children}
      </table>
    </div>
  );
}

export function Th({ children, className = "", ...rest }: ThHTMLAttributes<HTMLTableCellElement>) {
  return (
    <th
      scope="col"
      className={`h-9 border-b border-line px-4 text-xs font-medium whitespace-nowrap text-muted ${className}`}
      {...rest}
    >
      {children}
    </th>
  );
}

export function Td({ children, className = "", ...rest }: TdHTMLAttributes<HTMLTableCellElement>) {
  return (
    <td className={`h-14 border-b border-line px-4 align-middle text-fg ${className}`} {...rest}>
      {children}
    </td>
  );
}

/**
 * A table row that highlights on hover. Rows come in one after another
 * (the tbody staggers them). A resting row (a sleeping app) steps back to
 * the quieter text colors and comes back when it wakes.
 */
export function Tr({
  children,
  className = "",
  resting,
}: {
  children: ReactNode;
  className?: string;
  /** Sleep and wake: undefined for rows that never rest. */
  resting?: boolean;
}) {
  const rest = resting === undefined ? "" : resting ? "nook-wakeable nook-resting" : "nook-wakeable";
  return (
    <tr
      className={`animate-row-in transition-colors last:[&>td]:border-b-0 hover:bg-hover ${rest} ${className}`}
    >
      {children}
    </tr>
  );
}
