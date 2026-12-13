import {
  Activity,
  AppWindow,
  ArrowUpRight,
  Database,
  Gauge,
  HardDrive,
  LayoutGrid,
  type LucideIcon,
  Plus,
  Server,
  Settings,
  Ticket,
  User,
  UserCog,
  Users,
} from "@nook/ui";
import { useMemo } from "react";
import { useNavigate, useParams } from "react-router";

import type { Schemas } from "../../api/client";
import { useApps, useWorkspaces } from "../../lib/queries";
import { can } from "../../lib/roles";
import { useRuntime } from "../../lib/runtime";
import { useSession } from "../../lib/session";

/** One thing the palette can do: open a page or act on an app or workspace. */
export interface Command {
  id: string;
  group: "Actions" | "Apps" | "Pages" | "Workspaces";
  label: string;
  /** Extra words that should find it (a slug, a synonym). */
  keywords?: string | undefined;
  hint?: string | undefined;
  icon: LucideIcon;
  run: () => void;
}

/** The commands whose label or keywords contain every word of the query. */
export function filterCommands(commands: Command[], query: string): Command[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return commands;
  return commands.filter((c) => {
    const text = `${c.label} ${c.keywords ?? ""} ${c.group}`.toLowerCase();
    return words.every((w) => text.includes(w));
  });
}

/** What can be done with the app on screen, given its state. */
export function appActions(
  app: Schemas["AppListItem"],
  act: { start: () => void; wake: () => void; stop: () => void; open: (url: string) => void },
): Command[] {
  const name = app.name || app.slug;
  const url = app.url;
  const list: Command[] = [];
  const add = (id: string, label: string, run: () => void) =>
    list.push({ id: `x:${id}`, group: "Actions", label, keywords: app.slug, icon: AppWindow, run });
  if (url) {
    list.push({
      id: "x:open",
      group: "Actions",
      label: `Open ${name}`,
      keywords: "visit url new tab",
      icon: ArrowUpRight,
      run: () => {
        act.open(url);
      },
    });
  }
  if (app.desired_state === "stopped") add("start", `Start ${name}`, act.start);
  else if (app.health !== "not_deployed") {
    if (app.health === "sleeping") add("wake", `Wake ${name}`, act.wake);
    add("stop", `Stop ${name}`, act.stop);
  }
  return list;
}

const appPages = ["Deployments", "Logs", "Environment", "Access", "Database", "Settings"];

/** Everything reachable from the palette for the current user and workspace. */
export function useCommands(
  ws: string,
  on: { createWorkspace: () => void; stopApp: (slug: string) => void },
): Command[] {
  const navigate = useNavigate();
  const { app: slug = "" } = useParams();
  const me = useSession();
  const workspaces = useWorkspaces();
  const apps = useApps(ws);
  const { start, wake } = useRuntime(ws, slug);
  const { createWorkspace, stopApp } = on;
  const startApp = start.mutate;
  const wakeApp = wake.mutate;
  return useMemo(() => {
    const go = (to: string) => () => void navigate(to);
    const base = `/w/${ws}`;
    const role = workspaces.items.find((w) => w.slug === ws)?.role;
    const page = (to: string, label: string, icon: LucideIcon, keywords?: string): Command => ({
      id: `p:${to}`,
      group: "Pages",
      label,
      keywords,
      icon,
      run: go(to),
    });
    const action = (id: string, label: string, keywords: string, run: () => void): Command => ({
      id: `x:${id}`,
      group: "Actions",
      label,
      keywords,
      icon: Plus,
      run,
    });
    const current = apps.items.find((a) => a.slug === slug);
    const list: Command[] = [];
    if (current) {
      list.push(
        ...appActions(current, {
          start: () => {
            startApp();
          },
          wake: () => {
            wakeApp();
          },
          stop: () => {
            stopApp(slug);
          },
          open: (url) => window.open(url, "_blank", "noopener,noreferrer"),
        }),
        ...appPages.map((p) =>
          page(`${base}/apps/${slug}/${p.toLowerCase()}`, `${current.name || slug}: ${p}`, AppWindow),
        ),
      );
    }
    list.push(
      action("deploy", "Deploy an app", "new create", go(`${base}?deploy=1`)),
      ...(can(role, "invite").allowed
        ? [action("invite", "Invite someone", "member people", go(`${base}/members?invite=1`))]
        : []),
      action("create", "Create a workspace", "new team", createWorkspace),
      ...apps.items.map((a) => ({
        id: `app:${a.slug}`,
        group: "Apps" as const,
        label: a.name || a.slug,
        keywords: a.slug,
        hint: a.name && a.name !== a.slug ? a.slug : undefined,
        icon: AppWindow,
        run: go(`${base}/apps/${a.slug}`),
      })),
      page(base, "Apps", LayoutGrid),
      page(`${base}/databases`, "Databases", Database),
      page(`${base}/members`, "Members", Users, "invite people roles"),
      page(`${base}/settings`, "Workspace settings", Settings),
      page("/account", "Account and API tokens", User, "profile"),
    );
    if (me.user.is_instance_admin) {
      list.push(
        page("/admin", "Admin overview", Activity),
        page("/admin/nodes", "Nodes", Server, "admin workers"),
        page("/admin/join-tokens", "Join tokens", Ticket, "admin add node"),
        page("/admin/users", "Users", UserCog, "admin"),
        page("/admin/quotas", "Quotas", Gauge, "admin limits"),
        page("/admin/database", "App database server", HardDrive, "admin postgres backups"),
        page("/admin/settings", "Instance settings", Settings, "admin sign-up two-factor"),
      );
    }
    for (const w of workspaces.items) {
      list.push({
        id: `ws:${w.slug}`,
        group: "Workspaces",
        label: w.name,
        keywords: `${w.slug} switch`,
        hint: w.slug === ws ? "Current" : undefined,
        icon: LayoutGrid,
        run: go(`/w/${w.slug}`),
      });
    }
    return list;
  }, [
    apps.items,
    createWorkspace,
    me.user.is_instance_admin,
    navigate,
    slug,
    startApp,
    stopApp,
    wakeApp,
    workspaces.items,
    ws,
  ]);
}
