import { useQuery } from "@tanstack/react-query";
import {
  Presence,
  Activity,
  AppWindow,
  ChevronsUpDown,
  Database,
  Gauge,
  HardDrive,
  Icon,
  type LucideIcon,
  Menu,
  type MenuItem,
  PanelLeftClose,
  PanelLeftOpen,
  Server,
  Settings,
  Ticket,
  UserCog,
  Users,
} from "@nook/ui";
import { type ReactNode, useState } from "react";
import { NavLink, useParams } from "react-router";

import { client, unwrap } from "../../api/client";
import { loadAdminPages } from "../../lib/lazyPages";
import { useWorkspaces } from "../../lib/queries";
import { useSession } from "../../lib/session";
import { AccountMenu } from "./AccountMenu";
import { CreateWorkspaceDialog } from "./CreateWorkspace";
import { Mark } from "./Mark";

const preloadAdmin = () => {
  void loadAdminPages();
};

const roleLabel = { owner: "Owner", admin: "Admin", member: "Member" } as const;

function WorkspaceSwitcher({ collapsed }: { collapsed: boolean }) {
  const { ws } = useParams();
  const workspaces = useWorkspaces();
  const [creating, setCreating] = useState(false);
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
      onSelect: () => {
        setCreating(true);
      },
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
      <Presence>
        {creating ? (
          <CreateWorkspaceDialog
            onClose={() => {
              setCreating(false);
            }}
          />
        ) : null}
      </Presence>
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
          `flex h-8 items-center gap-2.5 rounded-md text-sm transition-colors duration-150 ${
            collapsed ? "w-9 justify-center" : "px-2"
          } ${
            isActive
              ? "bg-surface font-medium text-fg shadow-[0_0_0_1px_var(--line)]"
              : "text-secondary hover:bg-hover hover:text-fg"
          }`
        }
      >
        {({ isActive }) => (
          <>
            <Icon icon={icon} className={isActive ? "text-fg" : "text-muted"} />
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
    <div className="mt-6 first:mt-0">
      <h2 className={collapsed ? "sr-only" : "mb-2 px-2 text-xs text-muted"}>{label}</h2>
      <ul className="space-y-0.5">{children}</ul>
    </div>
  );
}

/** The installation's version. */
function useServerInfo() {
  return useQuery({
    queryKey: ["server"],
    queryFn: () => unwrap(client.GET("/api/v1/server")),
    staleTime: Infinity,
  });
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

const adminNav: NavEntry[] = [
  { to: "/admin", label: "Overview", icon: Activity, end: true },
  { to: "/admin/nodes", label: "Nodes", icon: Server },
  { to: "/admin/join-tokens", label: "Join tokens", icon: Ticket },
  { to: "/admin/users", label: "Users", icon: UserCog },
  { to: "/admin/quotas", label: "Quotas", icon: Gauge },
  { to: "/admin/database", label: "App database server", icon: HardDrive },
];

/**
 * The navigation: workspace switcher, the workspace's pages, the instance
 * admin pages (admins only), and the account menu and the version at the
 * bottom.
 */
export function Sidebar({
  collapsed,
  onToggle,
  onNavigate,
}: {
  collapsed: boolean;
  /** Collapses or expands the sidebar (absent in the drawer). */
  onToggle?: () => void;
  /** Called after following a link (the drawer closes). */
  onNavigate?: () => void;
}) {
  const me = useSession();
  const { ws } = useParams();
  const workspaces = useWorkspaces();
  const server = useServerInfo();
  const slug = ws ?? workspaces.items.find((w) => w.personal)?.slug ?? workspaces.items[0]?.slug;
  return (
    <div className="flex h-full flex-col bg-sidebar">
      <div className={`flex h-14 shrink-0 items-center gap-2 ${collapsed ? "justify-center px-2" : "px-4"}`}>
        <Mark />
        {collapsed ? null : <span className="flex-1 text-base font-medium text-fg">Nook</span>}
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
        <WorkspaceSwitcher collapsed={collapsed} />
      </div>
      <nav aria-label="Main" className={`mt-6 flex-1 overflow-y-auto ${collapsed ? "px-2.5" : "px-3"}`}>
        {slug ? (
          <NavSection label="Workspace" collapsed={collapsed}>
            {workspaceNav(slug).map((n) => (
              <NavItem key={n.to} {...n} collapsed={collapsed} onNavigate={onNavigate} />
            ))}
          </NavSection>
        ) : null}
        {me.user.is_instance_admin ? (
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
        {server.data && !collapsed ? (
          <p className="mt-2 truncate px-2 text-xs text-muted" title={`Nook ${server.data.version}`}>
            Nook <span className="font-mono">{server.data.version}</span>
          </p>
        ) : null}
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
