import { useRef } from "react";
import { NavLink, useLocation } from "react-router";

import { useSlidingIndicator } from "./motion";

export interface TabLink {
  to: string;
  label: string;
  /** Matches only the exact path (the first, index tab). */
  end?: boolean;
}

/** Route tabs: each tab is a link, the current one marked aria-current="page". */
export function TabNav({ tabs, label }: { tabs: TabLink[]; label: string }) {
  const list = useRef<HTMLUListElement>(null);
  // Re-renders with every navigation, so the indicator slides to its tab.
  useLocation();
  useSlidingIndicator(list);
  return (
    <nav aria-label={label} className="mb-8 overflow-x-auto overflow-y-hidden border-b border-line">
      <ul ref={list} className="flex gap-6">
        {tabs.map((t) => (
          <li key={t.to}>
            <NavLink
              to={t.to}
              end={t.end}
              className={({ isActive }) =>
                `relative inline-flex h-10 items-center text-sm whitespace-nowrap transition-colors ${
                  isActive ? "font-medium text-fg" : "text-secondary hover:text-fg"
                }`
              }
            >
              {({ isActive }) => (
                <>
                  {t.label}
                  {isActive ? (
                    <span
                      data-indicator
                      aria-hidden="true"
                      className="absolute inset-x-0 bottom-0 h-0.5 bg-fg"
                    />
                  ) : null}
                </>
              )}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}

export interface FilterOption<T extends string> {
  value: T;
  label: string;
  count?: number;
}

/**
 * A row of toggle buttons that filters a list in place; the selected one
 * is aria-pressed. For switching pages use TabNav.
 */
export function Filter<T extends string>({
  options,
  value,
  onChange,
  label,
}: {
  options: FilterOption<T>[];
  value: T;
  onChange: (value: T) => void;
  label: string;
}) {
  const root = useRef<HTMLDivElement>(null);
  useSlidingIndicator(root);
  return (
    <div
      ref={root}
      role="group"
      aria-label={label}
      className="inline-flex max-w-full overflow-x-auto overflow-y-hidden rounded-md border border-line-strong bg-surface p-0.5"
    >
      {options.map((o) => {
        const selected = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            aria-pressed={selected}
            onClick={() => {
              onChange(o.value);
            }}
            className={`relative inline-flex h-7 items-center rounded-sm px-2.5 text-sm whitespace-nowrap transition-colors ${
              selected ? "font-medium text-fg" : "text-secondary hover:text-fg"
            }`}
          >
            {selected ? (
              <span data-indicator aria-hidden="true" className="absolute inset-0 rounded-sm bg-raised" />
            ) : null}
            <span className="relative">
              {o.label}
              {o.count !== undefined ? (
                <>
                  {" "}
                  <span className="ml-1 text-xs text-muted tabular-nums">{o.count}</span>
                </>
              ) : null}
            </span>
          </button>
        );
      })}
    </div>
  );
}
