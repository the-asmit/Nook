import type { Schemas } from "../api/client";

export type Role = Schemas["Role"];

const rank: Record<Role, number> = { member: 1, admin: 2, owner: 3 };

/** Whether role is at least min (owner > admin > member). */
export function atLeast(role: Role | undefined, min: Role): boolean {
  return role !== undefined && rank[role] >= rank[min];
}

/**
 * What each workspace action needs, mirroring the server's checks so the
 * UI can hide or disable what a role cannot do. The server stays the
 * authority: a stale role still gets a clear 403 from the API.
 */
export const rules = {
  deleteApp: { role: "admin", reason: "Only workspace admins and owners can delete apps." },
  manageAccess: {
    role: "admin",
    reason: "Only workspace admins and owners can change who can open the app.",
  },
  manageSecrets: {
    role: "admin",
    reason: "Only workspace admins and owners can set, change or remove secrets.",
  },
  manageDatabase: { role: "admin", reason: "Only workspace admins and owners can manage app databases." },
  manageMembers: { role: "admin", reason: "Only workspace admins and owners can change members." },
  invite: { role: "admin", reason: "Only workspace admins and owners can invite people." },
  renameWorkspace: { role: "admin", reason: "Only workspace admins and owners can rename the workspace." },
  deleteWorkspace: { role: "owner", reason: "Only owners can delete the workspace." },
  grantOwner: { role: "owner", reason: "Only owners can grant or remove the owner role." },
  viewAuditLog: { role: "admin", reason: "Only workspace admins and owners can see the audit log." },
} as const satisfies Record<string, { role: Role; reason: string }>;

export type Rule = keyof typeof rules;

/** Whether role may perform the action, and why not. */
export function can(role: Role | undefined, rule: Rule): { allowed: boolean; reason: string } {
  const r = rules[rule];
  return { allowed: atLeast(role, r.role), reason: r.reason };
}
