import { Lock } from "lucide-react";
import type { ReactNode, TdHTMLAttributes, ThHTMLAttributes } from "react";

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
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  /** A status or figures shown next to the title. */
  meta?: ReactNode;
}) {
  return (
    <header className="mb-8 flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
      {/* At least 18rem before the actions wrap below, so on a phone the
          description keeps the full width instead of a narrow column. */}
      <div className="min-w-0 flex-[1_1_18rem]">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <h1 className="text-xl font-medium text-fg">{title}</h1>
          {meta}
        </div>
        {description ? <div className="mt-1 max-w-[70ch] text-base text-secondary">{description}</div> : null}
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
}) {
  return (
    <section
      className={`overflow-hidden rounded-lg border bg-surface ${tone === "danger" ? "border-bad/40" : "border-line"}`}
    >
      {title || actions ? (
        <header className="flex flex-wrap items-start justify-between gap-3 border-b border-line px-5 py-4">
          <div className="min-w-0">
            {title ? (
              <div className="flex items-center gap-1">
                <h2 className="text-base font-medium text-fg">{title}</h2>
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
 * A table that scrolls sideways on narrow screens (never up and down: it
 * grows with the page): in its own border, or
 * flush inside a Panel. It is positioned, so text hidden for screen readers
 * in its cells scrolls with it instead of widening the page.
 */
export function Table({
  children,
  label,
  flush = false,
}: {
  children: ReactNode;
  label: string;
  flush?: boolean;
}) {
  return (
    // overflow-x: auto would make overflow-y auto as well, and a subpixel
    // of height (or a row fading in) would then show a vertical scrollbar.
    <div
      className={`relative overflow-x-auto overflow-y-hidden ${flush ? "" : "rounded-lg border border-line bg-surface"}`}
    >
      <table className="w-full border-collapse text-left text-sm tabular-nums" aria-label={label}>
        {children}
      </table>
    </div>
  );
}

export function Th({ children, className = "", ...rest }: ThHTMLAttributes<HTMLTableCellElement>) {
  return (
    <th
      scope="col"
      className={`h-10 border-b border-line px-4 text-sm font-medium whitespace-nowrap text-secondary ${className}`}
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

/** A table row that highlights on hover. */
export function Tr({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <tr className={`animate-row-in transition-colors last:[&>td]:border-b-0 hover:bg-hover ${className}`}>
      {children}
    </tr>
  );
}
