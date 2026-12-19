import type { Schemas } from "../api/client";

export type AuditEntry = Schemas["AuditEntry"];

/**
 * Every audit action the server records (internal/audit/audit.go; a Go test
 * fails when one is missing here), by area, with what it means in words.
 * An action this list does not know is still shown, by its name.
 */
export const auditAreas = [
  {
    area: "app",
    label: "Apps",
    actions: {
      "app.create": "App created",
      "app.update": "App settings changed",
      "app.delete": "App deleted",
      "app.stop": "App stopped",
      "app.start": "App started",
      "app.evict": "Put to sleep to make room",
      "app.allow_root": "Run as root changed",
    },
  },
  {
    area: "deployment",
    label: "Deployments",
    actions: {
      "deployment.create": "Deployment started",
      "deployment.cancel": "Deployment canceled",
      "deployment.rollback": "Rolled back",
    },
  },
  {
    area: "env",
    label: "Environment",
    actions: { "env.set": "Variables set", "env.unset": "Variable removed" },
  },
  {
    area: "access",
    label: "Access",
    actions: {
      "access.set_mode": "Access mode changed",
      "access.grant": "Access granted",
      "access.revoke": "Access revoked",
    },
  },
  { area: "visitor", label: "Visitors", actions: { "visitor.sign_in": "Visitor signed in" } },
  {
    area: "database",
    label: "Databases",
    actions: {
      "database.create": "Database created",
      "database.delete": "Database deleted",
      "database.rotate_password": "Database password rotated",
      "database.dump": "Database dump made",
      "database.failover": "Database server failed over",
      "database.remove_server": "Database server removed",
    },
  },
  {
    area: "workspace",
    label: "Workspaces",
    actions: {
      "workspace.create": "Workspace created",
      "workspace.update": "Workspace renamed",
      "workspace.delete": "Workspace deleted",
    },
  },
  {
    area: "member",
    label: "Members",
    actions: { "member.role_change": "Role changed", "member.remove": "Member removed" },
  },
  {
    area: "invitation",
    label: "Invitations",
    actions: {
      "invitation.create": "Invited",
      "invitation.revoke": "Invitation revoked",
      "invitation.accept": "Invitation accepted",
    },
  },
  { area: "quota", label: "Quotas", actions: { "quota.update": "Quota changed" } },
  {
    area: "auth",
    label: "Sign-in",
    actions: {
      "auth.sign_in": "Signed in",
      "auth.sign_out": "Signed out",
      "auth.sign_in_failed": "Sign-in failed",
      "auth.sign_up_request": "Sign-up requested",
      "auth.email_verify": "Email address confirmed",
      "auth.password_set": "Password added",
      "auth.password_change": "Password changed",
      "auth.password_reset_request": "Password reset requested",
      "auth.password_reset": "Password reset",
      "auth.password_remove": "Password removed",
      "auth.identity_link": "Sign-in method linked",
      "auth.identity_unlink": "Sign-in method unlinked",
      "auth.two_factor_enable": "Two-factor turned on",
      "auth.two_factor_disable": "Two-factor turned off",
      "auth.recovery_codes_renew": "Recovery codes renewed",
      "auth.recovery_code_use": "Recovery code used",
    },
  },
  {
    area: "token",
    label: "API tokens",
    actions: { "token.create": "API token created", "token.revoke": "API token revoked" },
  },
  {
    area: "device",
    label: "CLI sign-in",
    actions: { "device.approve": "CLI sign-in approved", "device.deny": "CLI sign-in denied" },
  },
  {
    area: "user",
    label: "Users",
    actions: {
      "user.create": "Account created",
      "user.instance_admin_grant": "Made an instance admin",
      "user.disable": "User disabled",
      "user.enable": "User enabled",
    },
  },
  {
    area: "node",
    label: "Nodes",
    actions: {
      "node.join": "Node joined",
      "node.rejoin": "Node joined again",
      "node.drain": "Node drained",
      "node.undrain": "Node back in service",
      "node.remove": "Node removed",
      "node.certificate_renew": "Node certificate renewed",
      "node.label": "Node labels changed",
    },
  },
  {
    area: "join_token",
    label: "Join tokens",
    actions: { "join_token.create": "Join token created", "join_token.revoke": "Join token revoked" },
  },
  { area: "secrets", label: "Master key", actions: { "secrets.rotate_key": "Master key rotated" } },
  { area: "settings", label: "Sign-in settings", actions: { "settings.update": "Sign-in settings changed" } },
] as const satisfies readonly { area: string; label: string; actions: Record<string, string> }[];

/**
 * The areas whose actions belong to a workspace; the others (sign-ins,
 * nodes, the installation's settings) appear only in the installation's log.
 */
export const workspaceAreas: readonly string[] = [
  "app",
  "deployment",
  "env",
  "access",
  "database",
  "workspace",
  "member",
  "invitation",
  "quota",
];

const labels: Record<string, string> = Object.fromEntries(
  auditAreas.flatMap((a) => Object.entries(a.actions)),
);

/** What an action means in words; an unknown one by its name. */
export function actionLabel(action: string): string {
  return labels[action] ?? action;
}

function str(v: unknown): string | undefined {
  return typeof v === "string" && v !== "" ? v : undefined;
}

function list(v: unknown): string | undefined {
  if (!Array.isArray(v)) return undefined;
  const items = v.filter((x): x is string => typeof x === "string");
  if (items.length === 0) return undefined;
  return items.length > 3
    ? `${items.slice(0, 3).join(", ")} and ${String(items.length - 3)} more`
    : items.join(", ");
}

/** The app an entry is about, if any (by slug: it outlives a deleted app). */
export function entryApp(e: AuditEntry): string | undefined {
  const m = e.metadata;
  return str(m["app"]) ?? (e.target_type === "app" ? str(m["slug"]) : undefined);
}

/**
 * The entry's details in a few words: the deployment, the variables, the
 * people, the role or the node it concerns. Only what the metadata holds;
 * it never holds a secret.
 */
export function entryDetails(e: AuditEntry): string {
  const m = e.metadata;
  const parts: string[] = [];
  const number = typeof m["number"] === "number" ? m["number"] : undefined;
  const target = typeof m["rollback_to"] === "number" ? m["rollback_to"] : undefined;
  if (number !== undefined)
    parts.push(target !== undefined ? `#${String(number)} from #${String(target)}` : `#${String(number)}`);
  const keys = list(m["keys"]) ?? str(m["key"]);
  if (keys) parts.push(m["secret"] === true ? `${keys} (secret)` : keys);
  const people =
    list(m["emails"]) ?? str(m["email"]) ?? (e.target_type === "visitor" ? str(e.target_id) : undefined);
  if (people) parts.push(people);
  const mode = str(m["mode"]);
  if (mode) parts.push(mode);
  const from = str(m["old_role"]);
  const to = str(m["new_role"]) ?? str(m["role"]);
  if (from && to) parts.push(`${from} to ${to}`);
  else if (to) parts.push(to);
  const oldName = str(m["old_name"]);
  const newName = str(m["new_name"]);
  if (oldName && newName) parts.push(`${oldName} to ${newName}`);
  const method = str(m["method"]);
  if (method) parts.push(method);
  if (e.action === "app.allow_root" && typeof m["allowed"] === "boolean")
    parts.push(m["allowed"] ? "allowed" : "not allowed");
  const node = str(m["node"]) ?? (e.target_type === "node" ? str(m["name"]) : undefined);
  const moved = str(m["from"]) && str(m["to"]) ? `${String(m["from"])} to ${String(m["to"])}` : undefined;
  if (moved) parts.push(moved);
  else if (node) parts.push(node);
  if (e.target_type === "api_token" || e.target_type === "join_token") {
    const name = str(m["name"]);
    if (name) parts.push(name);
  }
  return parts.join(" · ");
}

/** The filters of the audit log page, as they appear in its address. */
export interface AuditFilters {
  workspace: string;
  actor: string;
  action: string;
  app: string;
  /** Local dates, YYYY-MM-DD; "to" is inclusive. */
  from: string;
  to: string;
}

export const filterNames = ["workspace", "actor", "action", "app", "from", "to"] as const;

const datePattern = /^\d{4}-\d{2}-\d{2}$/;

/** The start of a local date as an RFC 3339 time, or undefined. */
function startOf(date: string, addDays = 0): string | undefined {
  if (!datePattern.test(date)) return undefined;
  const [y, m, d] = date.split("-").map(Number);
  const t = new Date(y ?? 0, (m ?? 1) - 1, (d ?? 1) + addDays);
  return Number.isNaN(t.getTime()) ? undefined : t.toISOString();
}

/**
 * The API's query for the filters: a person by email, an action or area,
 * an app slug, and the days from and to (both whole local days).
 */
export function auditQuery(f: AuditFilters) {
  const q: { actor?: string; action?: string; app?: string; since?: string; until?: string } = {};
  if (f.actor.trim()) q.actor = f.actor.trim();
  if (f.action) q.action = f.action;
  if (f.app.trim()) q.app = f.app.trim().toLowerCase();
  const since = startOf(f.from);
  const until = startOf(f.to, 1);
  if (since) q.since = since;
  if (until) q.until = until;
  return q;
}
