import { NavLink } from "react-router";

export interface TabLink {
  to: string;
  label: string;
  /** Matches only the exact path (the first, index tab). */
  end?: boolean;
}

/** Route tabs: each tab is a link, the current one marked aria-current="page". */
export function TabNav({ tabs, label }: { tabs: TabLink[]; label: string }) {
  return (
    <nav aria-label={label} className="mb-6 overflow-x-auto border-b border-line">
      <ul className="flex gap-1">
        {tabs.map((t) => (
          <li key={t.to}>
            <NavLink
              to={t.to}
              end={t.end}
              className={({ isActive }) =>
                `-mb-px inline-block border-b-2 px-3 py-2 text-sm whitespace-nowrap ${
                  isActive
                    ? "border-fg font-medium text-fg"
                    : "border-transparent text-muted hover:border-line-strong hover:text-fg"
                }`
              }
            >
              {t.label}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}
