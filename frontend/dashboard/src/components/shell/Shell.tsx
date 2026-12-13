import { Modal, Presence, ChevronRight, Icon, Kbd, MenuIcon, Search } from "@nook/ui";
import { Fragment, useCallback, useEffect, useState } from "react";
import { Link, Outlet, useLocation, useParams } from "react-router";

import { adminPages } from "../../lib/adminPages";
import { usePreference } from "../../lib/preferences";
import { useWorkspaces } from "../../lib/queries";
import { useRuntime } from "../../lib/runtime";
import { CommandPalette } from "./CommandPalette";
import { CreateWorkspaceDialog } from "./CreateWorkspace";
import { RetryNote } from "./RetryNote";
import { StopDialog } from "../StopDialog";
import { Sidebar } from "./Sidebar";

// Apple keyboards show Cmd where others show Ctrl.
const apple = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.userAgent);

interface Crumb {
  label: string;
  to?: string;
}

const appTabs: Record<string, string> = {
  deployments: "Deployments",
  logs: "Logs",
  environment: "Environment",
  access: "Access",
  database: "Database",
  settings: "Settings",
};

const adminLabels: Record<string, string> = Object.fromEntries(
  adminPages.filter((p) => p.path !== "/admin").map((p) => [p.path.slice("/admin/".length), p.label]),
);

const workspacePages: Record<string, string> = {
  databases: "Databases",
  members: "Members",
  settings: "Settings",
};

const notFound: [Crumb] = [{ label: "Not found" }];

/** Where the page sits: workspace, section, app, tab; "Not found" for paths the dashboard does not have. */
function useCrumbs(): Crumb[] {
  const { pathname } = useLocation();
  const { ws, app } = useParams();
  const workspaces = useWorkspaces();
  const parts = pathname.split("/").filter(Boolean);
  if (parts[0] === "account") return parts.length === 1 ? [{ label: "Account" }] : notFound;
  if (parts[0] === "admin") {
    const page = parts[1];
    if (!page) return [{ label: "Admin" }];
    const label = adminLabels[page];
    return [{ label: "Admin", to: "/admin" }, label && parts.length === 2 ? { label } : notFound[0]];
  }
  if (parts[0] !== "w" || !ws) return parts.length === 0 ? [] : notFound;
  const name = workspaces.items.find((w) => w.slug === ws)?.name ?? ws;
  const base = `/w/${ws}`;
  const crumbs: Crumb[] = [{ label: name, to: base }];
  if (parts[2] === "apps" && app) {
    crumbs.push({ label: "Apps", to: base }, { label: app, to: `${base}/apps/${app}` });
    const tab = parts[4];
    if (tab) {
      const label = appTabs[tab];
      if (!label || (parts[5] && tab !== "deployments") || parts.length > 6) return [...crumbs, ...notFound];
      crumbs.push({ label, to: `${base}/apps/${app}/${tab}` });
      if (parts[5]) crumbs.push({ label: `#${parts[5]}` });
    } else {
      crumbs.push({ label: "Overview" });
    }
  } else {
    const label = parts[2] === undefined ? "Apps" : parts.length === 3 ? workspacePages[parts[2]] : undefined;
    crumbs.push(label ? { label } : notFound[0]);
  }
  return crumbs;
}

function Breadcrumbs() {
  const crumbs = useCrumbs();
  return (
    <nav aria-label="Breadcrumb" className="min-w-0">
      <ol className="flex min-w-0 items-center gap-1.5 text-sm">
        {crumbs.map((c, i) => {
          const last = i === crumbs.length - 1;
          return (
            <Fragment key={i}>
              {i > 0 ? (
                <li aria-hidden="true" className="text-muted">
                  <Icon icon={ChevronRight} />
                </li>
              ) : null}
              <li className="min-w-0 truncate">
                {last || !c.to ? (
                  <span
                    aria-current={last ? "page" : undefined}
                    className={last ? "text-fg" : "text-secondary"}
                  >
                    {c.label}
                  </span>
                ) : (
                  <Link to={c.to} className="text-secondary transition-colors duration-150 hover:text-fg">
                    {c.label}
                  </Link>
                )}
              </li>
            </Fragment>
          );
        })}
      </ol>
    </nav>
  );
}

/** The sidebar as a modal drawer on narrow screens. */
function Drawer({ onClose, onCreateWorkspace }: { onClose: () => void; onCreateWorkspace: () => void }) {
  return (
    <Modal
      label="Navigation"
      onClose={onClose}
      dismissOnBackdrop
      className="nook-layer-drawer m-0 h-full max-h-none w-72 max-w-[85vw] border-r border-line bg-sidebar p-0 text-fg"
    >
      <Sidebar
        collapsed={false}
        onNavigate={onClose}
        onCreateWorkspace={() => {
          onClose();
          onCreateWorkspace();
        }}
      />
    </Modal>
  );
}

/**
 * The page frame: a collapsible sidebar (a drawer on narrow screens), a top
 * bar with breadcrumbs, and the page.
 */
/** Which page a path belongs to: an app's tabs count as one page. */
export function routeKey(path: string): string {
  return /^\/w\/[^/]+\/apps\/[^/]+/.exec(path)?.[0] ?? path;
}

export function Shell() {
  const location = useLocation();
  const [sidebar, setSidebar] = usePreference("sidebar");
  const [drawer, setDrawer] = useState(false);
  const [palette, setPalette] = useState(false);
  const [creating, setCreating] = useState(false);
  const { ws } = useParams();
  const workspaces = useWorkspaces();
  const paletteWorkspace =
    ws ?? workspaces.items.find((w) => w.personal)?.slug ?? workspaces.items[0]?.slug ?? "";
  const collapsed = sidebar === "collapsed";
  const [stopping, setStopping] = useState("");
  const runtime = useRuntime(paletteWorkspace, stopping);
  const openCreate = useCallback(() => {
    setCreating(true);
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPalette((open) => !open);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
    };
  }, []);
  return (
    <div className="flex min-h-screen">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-surface focus:px-3 focus:py-2"
      >
        Skip to content
      </a>
      <aside
        className={`hidden shrink-0 border-r border-line bg-sidebar transition-[width] duration-200 lg:block ${collapsed ? "w-14" : "w-64"}`}
      >
        <div className="sticky top-0 z-20 h-screen">
          <Sidebar
            collapsed={collapsed}
            onToggle={() => {
              setSidebar(collapsed ? "expanded" : "collapsed");
            }}
            onCreateWorkspace={openCreate}
          />
        </div>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-10 flex h-14 shrink-0 items-center gap-3 border-b border-line bg-canvas/80 px-4 backdrop-blur-md backdrop-saturate-150 lg:px-8">
          <button
            type="button"
            onClick={() => {
              setDrawer(true);
            }}
            aria-label="Open navigation"
            className="-ml-1 inline-flex size-8 items-center justify-center rounded-md text-secondary transition-colors duration-150 hover:bg-hover hover:text-fg lg:hidden"
          >
            <Icon icon={MenuIcon} />
          </button>
          <Breadcrumbs />
          <button
            type="button"
            onClick={() => {
              setPalette(true);
            }}
            aria-keyshortcuts={apple ? "Meta+K" : "Control+K"}
            className="ml-auto inline-flex h-8 shrink-0 items-center gap-2 rounded-md border border-line-strong bg-surface pr-1.5 pl-2.5 text-sm text-secondary shadow-card transition-colors duration-150 hover:border-muted/40 hover:text-fg"
          >
            <Icon icon={Search} className="text-muted" />
            <span className="hidden sm:inline">Search</span>
            <span className="sr-only sm:hidden">Search</span>
            <span aria-hidden="true" className="hidden items-center gap-0.5 sm:inline-flex">
              <Kbd>{apple ? "Cmd" : "Ctrl"}</Kbd>
              <Kbd>K</Kbd>
            </span>
          </button>
        </header>
        <main id="main" className="mx-auto w-full max-w-[1280px] flex-1 overflow-x-clip px-4 py-8 lg:px-8">
          {/* Each page enters (fade and rise); an app's tabs stay one page,
              so its tab indicator slides instead. */}
          <div key={routeKey(location.pathname)} className="animate-route-in">
            <Outlet />
          </div>
        </main>
      </div>
      <RetryNote />
      <Presence>
        {palette && paletteWorkspace ? (
          <CommandPalette
            ws={paletteWorkspace}
            onClose={() => {
              setPalette(false);
            }}
            onCreateWorkspace={openCreate}
            onStopApp={setStopping}
          />
        ) : null}
      </Presence>
      <Presence>
        {creating ? (
          <CreateWorkspaceDialog
            onClose={() => {
              setCreating(false);
            }}
          />
        ) : null}
      </Presence>
      <Presence>
        {stopping ? (
          <StopDialog
            slug={stopping}
            onConfirm={runtime.stop}
            onClose={() => {
              setStopping("");
            }}
          />
        ) : null}
      </Presence>
      <Presence>
        {drawer ? (
          <Drawer
            onClose={() => {
              setDrawer(false);
            }}
            onCreateWorkspace={openCreate}
          />
        ) : null}
      </Presence>
    </div>
  );
}
