import {
  AppWindow,
  ChevronsUpDown,
  Database,
  Icon,
  Mark,
  type LucideIcon,
  Menu,
  type MenuItem,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  Users,
} from "@nook/ui";
import type { ReactNode } from "react";
import { NavLink, useParams } from "react-router";

import { auditWorkspaces, visibleAdminPages } from "../../lib/adminPages";
import { loadAdminPages } from "../../lib/lazyPages";
import { useWorkspaces } from "../../lib/queries";
import { useSession } from "../../lib/session";
import { AccountMenu } from "./AccountMenu";

const preloadAdmin = () => {
  void loadAdminPages();
};

const roleLabel = { owner: "Owner", admin: "Admin", member: "Member" } as const;

function WorkspaceSwitcher({ collapsed, onCreate }: { collapsed: boolean; onCreate: () => void }) {
  const { ws } = useParams();
  const workspaces = useWorkspaces();
  const current = workspaces.items.find((w) => w.slug === ws) ?? workspaces.items.find((w) => w.personal);
  const items: MenuItem[] = [
    { kind: "heading", label: "Workspaces" },
    ...workspaces.items.map((w): MenuItem => ({
      kind: "link",
      to: `/w/${w.slug}`,
      current: w.slug === current?.slug,
      label: (
        <span className="flex w-full items-center justify-between gap-4">
          <span className="truncate text-fg">{w.name}</span>
          <span className="text-xs text-muted">{roleLabel[w.role]}</span>
        </span>
      ),
    })),
    { kind: "separator" },
    {
      kind: "action",
      label: "Create a workspace",
      onSelect: onCreate,
    },
  ];
  return (
    <>
      <Menu
        label="Workspace"
        align="start"
        items={items}
        menuClassName="w-64"
        buttonClassName={`flex w-full items-center gap-2 rounded-md text-left transition-colors duration-150 hover:bg-hover ${
          collapsed ? "size-9 justify-center" : "h-12 px-2"
        }`}
        button={
          collapsed ? (
            <span
              aria-hidden="true"
              className="flex size-7 items-center justify-center rounded-md border border-line bg-surface text-xs font-medium text-fg"
            >
              {(current?.name ?? "?").slice(0, 1).toUpperCase()}
            </span>
          ) : (
            <>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium text-fg">
                  {current?.name ?? "Workspaces"}
                </span>
                <span className="block truncate text-xs text-muted">
                  {current
                    ? current.personal
                      ? `Personal, ${roleLabel[current.role].toLowerCase()}`
                      : roleLabel[current.role]
                    : ""}
                </span>
              </span>
              <Icon icon={ChevronsUpDown} className="text-muted" />
            </>
          )
        }
      />
    </>
  );
}

function NavItem({
  to,
  label,
  icon,
  end,
  collapsed,
  onNavigate,
  preload,
}: {
  /** Starts loading the page's code before the click. */
  preload?: (() => void) | undefined;
  to: string;
  label: string;
  icon: LucideIcon;
  end?: boolean;
  collapsed: boolean;
  onNavigate?: (() => void) | undefined;
}) {
  return (
    <li>
      <NavLink
        to={to}
        end={end}
        title={collapsed ? label : undefined}
        onClick={onNavigate}
        onPointerEnter={preload}
        onFocus={preload}
        className={({ isActive }) =>
          `flex h-8 items-center gap-2.5 rounded-md text-sm font-medium [@media(max-height:720px)]:h-7 transition-colors duration-150 ${
            collapsed ? "w-9 justify-center" : "px-2.5"
          } ${
            isActive ? "nook-corner bg-accent-soft text-fg" : "text-secondary hover:bg-hover hover:text-fg"
          }`
        }
      >
        {({ isActive }) => (
          <>
            <Icon icon={icon} className={isActive ? "text-accent" : "text-muted"} />
            <span className={collapsed ? "sr-only" : "min-w-0 truncate"}>{label}</span>
          </>
        )}
      </NavLink>
    </li>
  );
}

function NavSection({
  label,
  collapsed,
  children,
}: {
  label: string;
  collapsed: boolean;
  children: ReactNode;
}) {
  return (
    <div className="mt-6 first:mt-0 [@media(max-height:720px)]:mt-3">
      <h2 className={collapsed ? "sr-only" : "mb-2 px-2 text-xs text-muted"}>{label}</h2>
      <ul className="space-y-0.5">{children}</ul>
    </div>
  );
}

interface NavEntry {
  to: string;
  label: string;
  icon: LucideIcon;
  end?: boolean;
}

const workspaceNav = (slug: string): NavEntry[] => [
  { to: `/w/${slug}`, label: "Apps", icon: AppWindow, end: true },
  { to: `/w/${slug}/databases`, label: "Databases", icon: Database },
  { to: `/w/${slug}/members`, label: "Members", icon: Users },
  { to: `/w/${slug}/settings`, label: "Settings", icon: Settings, end: true },
];

/**
 * The navigation: workspace switcher, the workspace's pages, the admin
 * pages (all for instance admins, the audit log for workspace admins), and
 * the account menu at the
 * bottom.
 */
export function Sidebar({
  collapsed,
  onToggle,
  onNavigate,
  onCreateWorkspace,
}: {
  collapsed: boolean;
  /**
   * Opens the shell's "Create a workspace" dialog (the drawer closes first,
   * so the dialog is not stacked on top of it).
   */
  onCreateWorkspace: () => void;
  /** Collapses or expands the sidebar (absent in the drawer). */
  onToggle?: () => void;
  /** Called after following a link (the drawer closes). */
  onNavigate?: () => void;
}) {
  const me = useSession();
  const { ws } = useParams();
  const workspaces = useWorkspaces();
  const slug = ws ?? workspaces.items.find((w) => w.personal)?.slug ?? workspaces.items[0]?.slug;
  // Workspace admins see the audit log only, opened on the workspace they
  // are in when they administer it.
  const current = auditWorkspaces(workspaces.items).find((w) => w.slug === slug);
  const adminNav: NavEntry[] = visibleAdminPages(me.user.is_instance_admin, workspaces.items).map((p) => ({
    to:
      p.path === "/admin/audit" && !me.user.is_instance_admin && current
        ? `${p.path}?workspace=${encodeURIComponent(current.slug)}`
        : p.path,
    label: p.label,
    icon: p.icon,
    end: p.path === "/admin",
  }));
  return (
    <div className="flex h-full flex-col bg-sidebar">
      <div className={`flex h-14 shrink-0 items-center gap-2 ${collapsed ? "justify-center px-2" : "px-4"}`}>
        <Mark />
        {collapsed ? null : (
          <span className="flex-1 text-base font-semibold tracking-heading text-fg">Nook</span>
        )}
        {onToggle && !collapsed ? (
          <button
            type="button"
            onClick={onToggle}
            aria-label="Collapse the sidebar"
            title="Collapse the sidebar"
            className="inline-flex size-8 items-center justify-center rounded-md text-muted transition-colors duration-150 hover:bg-hover hover:text-fg"
          >
            <Icon icon={PanelLeftClose} />
          </button>
        ) : null}
      </div>
      <div className={collapsed ? "px-2.5" : "px-3"}>
        <WorkspaceSwitcher collapsed={collapsed} onCreate={onCreateWorkspace} />
      </div>
      {/* Only the navigation scrolls, and only when the window is too short
          for it: the header, switcher and account menu stay in place. */}
      <nav
        aria-label="Main"
        className={`nook-scroll-quiet mt-6 min-h-0 flex-1 overflow-y-auto overscroll-contain pb-2 [@media(max-height:720px)]:mt-3 ${collapsed ? "px-2.5" : "px-3"}`}
      >
        {slug ? (
          <NavSection label="Workspace" collapsed={collapsed}>
            {workspaceNav(slug).map((n) => (
              <NavItem key={n.to} {...n} collapsed={collapsed} onNavigate={onNavigate} />
            ))}
          </NavSection>
        ) : null}
        {adminNav.length > 0 ? (
          <NavSection label="Admin" collapsed={collapsed}>
            {adminNav.map((n) => (
              <NavItem
                key={n.to}
                {...n}
                collapsed={collapsed}
                onNavigate={onNavigate}
                preload={preloadAdmin}
              />
            ))}
          </NavSection>
        ) : null}
      </nav>
      <div className={`shrink-0 border-t border-line py-3 ${collapsed ? "px-2.5" : "px-3"}`}>
        <AccountMenu collapsed={collapsed} />
        {onToggle && collapsed ? (
          <button
            type="button"
            onClick={onToggle}
            aria-label="Expand the sidebar"
            title="Expand the sidebar"
            className="mt-2 inline-flex size-9 items-center justify-center rounded-md text-muted transition-colors duration-150 hover:bg-hover hover:text-fg"
          >
            <Icon icon={PanelLeftOpen} />
          </button>
        ) : null}
      </div>
    </div>
  );
}
