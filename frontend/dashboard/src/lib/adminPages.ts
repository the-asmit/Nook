import { Activity, Gauge, HardDrive, KeyRound, type LucideIcon, Server, Ticket, UserCog } from "@nook/ui";

/** One instance admin page, as the sidebar, the command palette and the breadcrumbs name it. */
export interface AdminPage {
  path: string;
  label: string;
  icon: LucideIcon;
  /** The command palette's name, where "Overview" alone would be unclear. */
  paletteLabel?: string;
  /** More words the command palette matches. */
  keywords?: string;
}

/** The instance admin pages, in sidebar order: the one list all navigation reads. */
export const adminPages: AdminPage[] = [
  { path: "/admin", label: "Overview", icon: Activity, paletteLabel: "Admin overview" },
  { path: "/admin/nodes", label: "Nodes", icon: Server, keywords: "admin workers" },
  { path: "/admin/join-tokens", label: "Join tokens", icon: Ticket, keywords: "admin add node" },
  { path: "/admin/users", label: "Users", icon: UserCog, keywords: "admin" },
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
