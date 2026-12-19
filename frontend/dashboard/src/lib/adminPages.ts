import {
  Activity,
  Gauge,
  HardDrive,
  KeyRound,
  type LucideIcon,
  ScrollText,
  Server,
  Ticket,
  UserCog,
} from "@nook/ui";

import type { Schemas } from "../api/client";
import { can } from "./roles";

/** One instance admin page, as the sidebar, the command palette and the breadcrumbs name it. */
export interface AdminPage {
  path: string;
  label: string;
  icon: LucideIcon;
  /** The command palette's name, where "Overview" alone would be unclear. */
  paletteLabel?: string;
  /** More words the command palette matches. */
  keywords?: string;
  /**
   * Also open to workspace admins and owners, for their workspaces (the
   * server scopes what they see).
   */
  workspaceAdmins?: boolean;
}

/** The instance admin pages, in sidebar order: the one list all navigation reads. */
export const adminPages: AdminPage[] = [
  { path: "/admin", label: "Overview", icon: Activity, paletteLabel: "Admin overview" },
  { path: "/admin/nodes", label: "Nodes", icon: Server, keywords: "admin workers" },
  { path: "/admin/join-tokens", label: "Join tokens", icon: Ticket, keywords: "admin add node" },
  { path: "/admin/users", label: "Users", icon: UserCog, keywords: "admin" },
  {
    path: "/admin/audit",
    label: "Audit log",
    icon: ScrollText,
    keywords: "admin history changes who did",
    workspaceAdmins: true,
  },
  { path: "/admin/quotas", label: "Quotas", icon: Gauge, keywords: "admin limits" },
  {
    path: "/admin/database",
    label: "App database server",
    icon: HardDrive,
    keywords: "admin postgres backups",
  },
  {
    path: "/admin/settings",
    label: "Sign-in settings",
    icon: KeyRound,
    keywords: "admin sign-up two-factor methods",
  },
];

/** The workspaces whose audit log the user may read (admin or owner). */
export function auditWorkspaces(workspaces: readonly Schemas["Workspace"][]): Schemas["Workspace"][] {
  return workspaces.filter((w) => can(w.role, "viewAuditLog").allowed);
}

/**
 * The admin pages a user sees: all of them for instance administrators;
 * for others, those open to workspace admins, if they administer one.
 */
export function visibleAdminPages(
  isInstanceAdmin: boolean,
  workspaces: readonly Schemas["Workspace"][],
): AdminPage[] {
  if (isInstanceAdmin) return adminPages;
  return auditWorkspaces(workspaces).length > 0 ? adminPages.filter((p) => p.workspaceAdmins) : [];
}
