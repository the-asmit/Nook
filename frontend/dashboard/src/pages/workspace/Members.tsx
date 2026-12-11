import {
  Tooltip,
  Table,
  Presence,
  Button,
  ConfirmDialog,
  ErrorState,
  Icon,
  InlineError,
  LoadMore,
  PageHeader,
  Panel,
  Plus,
  RelativeTime,
  RoleNotice,
  SkeletonTable,
  Tag,
  Td,
  Th,
  Tr,
  useToast,
  RowActions,
} from "@nook/ui";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useNavigate } from "react-router";

import { RolesHelp } from "../../components/help";
import { client, type Schemas, unwrap } from "../../api/client";
import { keys, usePaged } from "../../lib/queries";
import { atLeast, can, type Role } from "../../lib/roles";
import { useSession, useTitle } from "../../lib/session";
import { useFlag } from "../../lib/useFlag";
import { InviteDialog, OpenInvitations } from "./Invitations";
import { useWorkspaceContext } from "./WorkspaceLayout";

const roles: Role[] = ["member", "admin", "owner"];

/** Why the only owner can neither leave nor change their role. */
export const lastOwnerReason = "A workspace needs at least one owner. Make another member an owner first.";

/** Which roles the viewer may give a member who currently has `current`. */
export function assignableRoles(viewer: Role, current: Role): Role[] {
  if (!atLeast(viewer, "admin")) return [];
  // Only owners can touch the owner role, in either direction.
  if (viewer !== "owner" && current === "owner") return [];
  return roles.filter((r) => viewer === "owner" || r !== "owner");
}

/** "Owner", "Admin", "Member". */
export function roleLabel(role: Role): string {
  return role.charAt(0).toUpperCase() + role.slice(1);
}

/** Members and their roles, open invitations; inviting, changing roles, removing. */
export function Members() {
  const workspace = useWorkspaceContext();
  const me = useSession();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const notify = useToast();
  useTitle("Members", workspace.name);
  const manage = can(workspace.role, "manageMembers");
  const invite = can(workspace.role, "invite");
  const [inviting, setInviting] = useFlag("invite");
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
      notify(`Role changed to ${role}`);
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
      notify(`You left ${workspace.name}`);
      await navigate("/", { replace: true });
      return;
    }
    await queryClient.invalidateQueries({ queryKey: keys.members(workspace.slug) });
    notify(`Removed ${m.user.email}`);
  };

  const owners = members.items.filter((m) => m.role === "owner").length;
  return (
    <>
      <PageHeader
        title="Members"
        description={`Everyone who can see and deploy apps in ${workspace.name}, and what their role lets them do`}
        actions={
          invite.allowed ? (
            <Button
              variant="primary"
              onClick={() => {
                setInviting(true);
              }}
            >
              <Icon icon={Plus} />
              Invite someone
            </Button>
          ) : null
        }
      />
      <div className="space-y-8">
        {!manage.allowed ? <RoleNotice>{manage.reason}</RoleNotice> : null}
        {members.isPending ? (
          <SkeletonTable label="Loading members" columns={4} rows={3} />
        ) : members.isError ? (
          <ErrorState error={members.error} onRetry={() => void members.refetch()} />
        ) : (
          <Panel
            title={`${members.items.length}${members.hasNextPage ? "+" : ""} ${members.items.length === 1 && !members.hasNextPage ? "member" : "members"}`}
            help={<RolesHelp />}
            flush
          >
            <div className="px-5 empty:hidden">
              <InlineError error={changeRole.error} />
            </div>
            <Table flush label="Members">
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
                  // The server refuses too: a workspace keeps at least one owner.
                  const lastOwner = m.role === "owner" && owners === 1 && !members.hasNextPage;
                  const tipId = `last-owner-${m.user.id}`;
                  return (
                    <Tr key={m.user.id}>
                      <Td>
                        <div className="flex items-center gap-2 font-medium">
                          {m.user.name || m.user.email}
                          {self ? <Tag>You</Tag> : null}
                        </div>
                        {m.user.name ? <div className="mt-0.5 text-sm text-muted">{m.user.email}</div> : null}
                      </Td>
                      <Td>
                        {options.length > 0 && lastOwner ? (
                          <Tooltip id={`${tipId}-role`} text={lastOwnerReason}>
                            <select
                              aria-label={`Role of ${m.user.email}`}
                              aria-describedby={`${tipId}-role`}
                              value={m.role}
                              disabled
                              className="h-8 cursor-not-allowed rounded-md border border-line-strong bg-surface px-2 text-sm text-fg opacity-60"
                            >
                              <option value={m.role}>{roleLabel(m.role)}</option>
                            </select>
                          </Tooltip>
                        ) : options.length > 0 ? (
                          <select
                            aria-label={`Role of ${m.user.email}`}
                            value={m.role}
                            disabled={changeRole.isPending}
                            onChange={(e) => {
                              changeRole.mutate({ user: m.user.id, role: e.target.value as Role });
                            }}
                            className="h-8 rounded-md border border-line-strong bg-surface px-2 text-sm text-fg"
                          >
                            {options.map((r) => (
                              <option key={r} value={r}>
                                {roleLabel(r)}
                              </option>
                            ))}
                          </select>
                        ) : (
                          roleLabel(m.role)
                        )}
                      </Td>
                      <Td className="whitespace-nowrap text-secondary">
                        <RelativeTime at={m.joined_at} />
                      </Td>
                      <Td className="text-right">
                        {removable && lastOwner ? (
                          <Tooltip id={`${tipId}-remove`} text={lastOwnerReason}>
                            <Button
                              size="sm"
                              variant="danger-outline"
                              aria-label={self ? "Leave the workspace" : `Remove ${m.user.email}`}
                              aria-disabled="true"
                              aria-describedby={`${tipId}-remove`}
                              className="cursor-not-allowed opacity-50"
                            >
                              {self ? "Leave" : "Remove"}
                            </Button>
                          </Tooltip>
                        ) : removable ? (
                          <RowActions
                            name={m.user.email}
                            actions={[
                              {
                                label: self ? "Leave" : "Remove",
                                accessibleLabel: self ? "Leave the workspace" : `Remove ${m.user.email}`,
                                danger: true,
                                onSelect: () => {
                                  setRemoving(m);
                                },
                              },
                            ]}
                          />
                        ) : null}
                      </Td>
                    </Tr>
                  );
                })}
              </tbody>
            </Table>
            <div className="px-5 pb-4 empty:hidden">
              <LoadMore query={members} />
            </div>
          </Panel>
        )}
        {invite.allowed ? <OpenInvitations workspace={workspace} /> : null}
      </div>
      <Presence>
        {inviting && invite.allowed ? (
          <InviteDialog
            workspace={workspace}
            onClose={() => {
              setInviting(false);
            }}
          />
        ) : null}
      </Presence>
      <Presence>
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
      </Presence>
    </>
  );
}
