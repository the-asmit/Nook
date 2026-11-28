import { Link, NavLink, Outlet, useParams } from "react-router";

import { client, unwrap } from "../api/client";
import { useWorkspaces } from "../lib/queries";
import { useSession } from "../lib/session";
import { ChevronDown, Logo } from "./Icons";
import { Menu, type MenuItem } from "./Menu";

async function signOut() {
  try {
    await unwrap(client.POST("/api/v1/auth/logout"));
  } finally {
    window.location.assign("/signed-out");
  }
}

function initials(name: string, email: string): string {
  const source = name.trim() || email;
  const parts = source.split(/[\s@.]+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts[1]?.[0] ?? "")).toUpperCase() || "?";
}

function WorkspaceSwitcher() {
  const { ws } = useParams();
  const workspaces = useWorkspaces();
  const current = workspaces.items.find((w) => w.slug === ws);
  const items: MenuItem[] = [
    { kind: "heading", label: "Workspaces" },
    ...workspaces.items.map((w): MenuItem => ({
      kind: "link",
      to: `/w/${w.slug}`,
      current: w.slug === ws,
      label: (
        <span className="flex w-full items-center justify-between gap-3">
          <span className="truncate">{w.name}</span>
          <span className="text-xs text-muted">{w.personal ? "personal" : w.role}</span>
        </span>
      ),
    })),
  ];
  return (
    <Menu
      label="Switch workspace"
      align="start"
      items={items}
      button={
        <>
          <span className="max-w-48 truncate font-medium">{current?.name ?? ws ?? "Workspaces"}</span>
          <ChevronDown className="text-muted" />
        </>
      }
    />
  );
}

function AccountMenu() {
  const me = useSession();
  const avatar = me.user.avatar_url.startsWith("https://") ? me.user.avatar_url : "";
  return (
    <Menu
      label="Account"
      items={[
        { kind: "heading", label: me.user.email },
        { kind: "link", to: "/account", label: "Account and API tokens" },
        {
          kind: "action",
          label: "Sign out",
          onSelect: () => {
            void signOut();
          },
        },
      ]}
      button={
        <>
          {avatar ? (
            <img src={avatar} alt="" className="size-6 rounded-full" referrerPolicy="no-referrer" />
          ) : (
            <span
              aria-hidden="true"
              className="flex size-6 items-center justify-center rounded-full bg-accent-soft text-[0.65rem] font-semibold text-accent"
            >
              {initials(me.user.name, me.user.email)}
            </span>
          )}
          <span className="hidden max-w-40 truncate sm:inline">{me.user.name || me.user.email}</span>
          <ChevronDown className="text-muted" />
        </>
      }
    />
  );
}

const navClass = ({ isActive }: { isActive: boolean }) =>
  `rounded-md px-2.5 py-1 text-sm ${isActive ? "bg-subtle font-medium text-fg" : "text-muted hover:text-fg"}`;

/** The page frame: header with workspace switcher, navigation and account menu. */
export function Shell() {
  const me = useSession();
  const { ws } = useParams();
  return (
    <div className="flex min-h-screen flex-col">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:rounded focus:bg-surface focus:px-3 focus:py-2"
      >
        Skip to content
      </a>
      <header className="sticky top-0 z-10 border-b border-line bg-surface/95 backdrop-blur">
        <div className="mx-auto flex h-12 max-w-7xl items-center gap-3 px-4">
          <Link to="/" className="flex items-center gap-2 text-fg" aria-label="Nook home">
            <Logo className="text-fg" />
          </Link>
          <span aria-hidden="true" className="text-line-strong">
            /
          </span>
          <WorkspaceSwitcher />
          <nav aria-label="Main" className="ml-2 flex items-center gap-1">
            {ws ? (
              <>
                <NavLink to={`/w/${ws}`} end className={navClass}>
                  Apps
                </NavLink>
                <NavLink to={`/w/${ws}/settings`} className={navClass}>
                  Workspace
                </NavLink>
              </>
            ) : null}
            {me.user.is_instance_admin ? (
              <NavLink to="/admin" className={navClass}>
                Admin
              </NavLink>
            ) : null}
          </nav>
          <div className="ml-auto">
            <AccountMenu />
          </div>
        </div>
      </header>
      <main id="main" className="mx-auto w-full max-w-7xl flex-1 px-4 py-6">
        <Outlet />
      </main>
    </div>
  );
}
