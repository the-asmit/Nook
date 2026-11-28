import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useNavigate } from "react-router";

import { client, type Schemas, unwrap } from "../../api/client";
import { Button } from "../../components/Button";
import { ConfirmDialog } from "../../components/Dialog";
import { RoleNotice, Table, Td, Th } from "../../components/Layout";
import { LoadMore } from "../../components/LoadMore";
import { ErrorState, InlineError, Loading } from "../../components/States";
import { useToast } from "../../components/Toast";
import { absoluteTime, relativeTime } from "../../lib/format";
import { keys, usePaged } from "../../lib/queries";
import { atLeast, can, type Role } from "../../lib/roles";
import { useSession } from "../../lib/session";
import { useWorkspaceContext } from "./WorkspaceLayout";

const roles: Role[] = ["member", "admin", "owner"];

/** Which roles the viewer may give a member who currently has `current`. */
export function assignableRoles(viewer: Role, current: Role): Role[] {
  if (!atLeast(viewer, "admin")) return [];
  // Only owners can touch the owner role, in either direction.
  if (viewer !== "owner" && current === "owner") return [];
  return roles.filter((r) => viewer === "owner" || r !== "owner");
}

/** Members and their roles; changing roles and removing members. */
export function Members() {
  const workspace = useWorkspaceContext();
  const me = useSession();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const notify = useToast();
  const manage = can(workspace.role, "manageMembers");
  const [removing, setRemoving] = useState<Schemas["Member"] | null>(null);
  const members = usePaged<Schemas["Member"]>(keys.members(workspace.slug), (cursor) =>
    unwrap(
      client.GET("/api/v1/workspaces/{slug}/members", {
        params: { path: { slug: workspace.slug }, query: { limit: 100, cursor } },
      }),
    ),
  );
  const changeRole = useMutation({
    mutationFn: ({ user, role }: { user: string; role: Role }) =>
      unwrap(
        client.PATCH("/api/v1/workspaces/{slug}/members/{user_id}", {
          params: { path: { slug: workspace.slug, user_id: user } },
          body: { role },
        }),
      ),
    onSuccess: async (_, { role }) => {
      await queryClient.invalidateQueries({ queryKey: keys.members(workspace.slug) });
      notify(`Role changed to ${role}.`);
    },
  });
  const remove = async (m: Schemas["Member"]) => {
    await unwrap(
      client.DELETE("/api/v1/workspaces/{slug}/members/{user_id}", {
        params: { path: { slug: workspace.slug, user_id: m.user.id } },
      }),
    );
    if (m.user.id === me.user.id) {
      await queryClient.invalidateQueries({ queryKey: keys.workspaces });
      notify(`You left ${workspace.name}.`);
      await navigate("/", { replace: true });
      return;
    }
    await queryClient.invalidateQueries({ queryKey: keys.members(workspace.slug) });
    notify(`Removed ${m.user.email}.`);
  };

  if (members.isPending) return <Loading label="Loading members" />;
  if (members.isError) return <ErrorState error={members.error} onRetry={() => void members.refetch()} />;
  return (
    <div className="space-y-3">
      {!manage.allowed ? <RoleNotice>{manage.reason}</RoleNotice> : null}
      <InlineError error={changeRole.error} />
      <Table label="Members">
        <thead>
          <tr>
            <Th>Member</Th>
            <Th>Role</Th>
            <Th>Joined</Th>
            <Th>
              <span className="sr-only">Actions</span>
            </Th>
          </tr>
        </thead>
        <tbody>
          {members.items.map((m) => {
            const self = m.user.id === me.user.id;
            const options = assignableRoles(workspace.role, m.role);
            const removable = self || (options.length > 0 && manage.allowed);
            return (
              <tr key={m.user.id}>
                <Td>
                  <div className="font-medium">
                    {m.user.name || m.user.email}
                    {self ? <span className="ml-1.5 text-xs text-muted">(you)</span> : null}
                  </div>
                  {m.user.name ? <div className="text-xs text-muted">{m.user.email}</div> : null}
                </Td>
                <Td>
                  {options.length > 0 ? (
                    <select
                      aria-label={`Role of ${m.user.email}`}
                      value={m.role}
                      disabled={changeRole.isPending}
                      onChange={(e) => {
                        changeRole.mutate({ user: m.user.id, role: e.target.value as Role });
                      }}
                      className="h-7 rounded-md border border-line-strong bg-surface px-2 text-sm"
                    >
                      {options.map((r) => (
                        <option key={r} value={r}>
                          {r}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <span className="capitalize">{m.role}</span>
                  )}
                </Td>
                <Td className="text-muted">
                  <time dateTime={m.joined_at} title={absoluteTime(m.joined_at)}>
                    {relativeTime(m.joined_at)}
                  </time>
                </Td>
                <Td className="text-right">
                  {removable ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      aria-label={self ? "Leave the workspace" : `Remove ${m.user.email}`}
                      onClick={() => {
                        setRemoving(m);
                      }}
                    >
                      {self ? "Leave" : "Remove"}
                    </Button>
                  ) : null}
                </Td>
              </tr>
            );
          })}
        </tbody>
      </Table>
      <LoadMore query={members} />
      {removing ? (
        <ConfirmDialog
          title={
            removing.user.id === me.user.id ? `Leave ${workspace.name}?` : `Remove ${removing.user.email}?`
          }
          confirmLabel={removing.user.id === me.user.id ? "Leave workspace" : "Remove member"}
          onConfirm={() => remove(removing)}
          onClose={() => {
            setRemoving(null);
          }}
        >
          {removing.user.id === me.user.id
            ? "You lose access to its apps until someone invites you again."
            : "They lose access to the workspace and its apps at once."}
        </ConfirmDialog>
      ) : null}
    </div>
  );
}
