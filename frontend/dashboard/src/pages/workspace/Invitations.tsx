import {
  Table,
  Button,
  Dialog,
  ErrorState,
  InlineError,
  LoadMore,
  Panel,
  RelativeTime,
  SelectField,
  SkeletonTable,
  Td,
  TextField,
  Th,
  Tr,
  useToast,
  RowActions,
} from "@nook/ui";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { type SubmitEvent, useId, useState } from "react";

import { client, type Schemas, unwrap } from "../../api/client";
import { keys, usePaged } from "../../lib/queries";
import { can, type Role } from "../../lib/roles";
import { roleLabel } from "./Members";

/** Invites an email to the workspace (admins and owners). */
export function InviteDialog({
  workspace,
  onClose,
}: {
  workspace: Schemas["Workspace"];
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const notify = useToast();
  const formId = useId();
  const owner = can(workspace.role, "grantOwner");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Role>("member");
  const create = useMutation({
    mutationFn: () =>
      unwrap(
        client.POST("/api/v1/workspaces/{slug}/invitations", {
          params: { path: { slug: workspace.slug } },
          body: { email: email.trim(), role },
        }),
      ),
    onSuccess: async (inv) => {
      await queryClient.invalidateQueries({ queryKey: keys.invitations(workspace.slug) });
      notify(`Invited ${inv.email}. They join at their next sign-in`);
      onClose();
    },
  });
  const submit = (e: SubmitEvent) => {
    e.preventDefault();
    if (email.trim()) create.mutate();
  };
  return (
    <Dialog
      title={`Invite someone to ${workspace.name}`}
      description="The invitation lets that email sign in and join, even from another domain"
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button
            type="submit"
            form={formId}
            variant="primary"
            loading={create.isPending}
            disabled={email.trim() === ""}
          >
            Send invitation
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={submit} className="space-y-4">
        <TextField
          label="Email"
          type="email"
          value={email}
          maxLength={320}
          onChange={(e) => {
            setEmail(e.target.value);
          }}
          autoComplete="off"
          required
        />
        <SelectField
          label="Role"
          value={role}
          onChange={(e) => {
            setRole(e.target.value as Role);
          }}
        >
          <option value="member">Member</option>
          <option value="admin">Admin</option>
          {owner.allowed ? <option value="owner">Owner</option> : null}
        </SelectField>
        <InlineError error={create.error} />
      </form>
    </Dialog>
  );
}

/** Invitations nobody has accepted yet, with revoke. */
export function OpenInvitations({ workspace }: { workspace: Schemas["Workspace"] }) {
  const queryClient = useQueryClient();
  const notify = useToast();
  const invitations = usePaged<Schemas["Invitation"]>(keys.invitations(workspace.slug), (cursor) =>
    unwrap(
      client.GET("/api/v1/workspaces/{slug}/invitations", {
        params: { path: { slug: workspace.slug }, query: { limit: 100, cursor } },
      }),
    ),
  );
  const revoke = useMutation({
    mutationFn: (id: string) =>
      unwrap(
        client.DELETE("/api/v1/workspaces/{slug}/invitations/{invitation_id}", {
          params: { path: { slug: workspace.slug, invitation_id: id } },
        }),
      ),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: keys.invitations(workspace.slug) });
      notify("Invitation revoked");
    },
  });

  if (invitations.isPending) return <SkeletonTable label="Loading invitations" columns={4} rows={2} />;
  if (invitations.isError) {
    return <ErrorState error={invitations.error} onRetry={() => void invitations.refetch()} />;
  }
  return (
    <Panel
      title="Open invitations"
      description="People invited who have not signed in yet. They join with the role shown."
      flush
    >
      {invitations.items.length === 0 ? (
        <p className="px-5 py-5 text-base text-secondary">
          No open invitations. Anyone you invite appears here until they sign in.
        </p>
      ) : (
        <>
          <div className="px-5 empty:hidden">
            <InlineError error={revoke.error} />
          </div>
          <Table flush label="Open invitations">
            <thead>
              <tr>
                <Th>Email</Th>
                <Th>Role</Th>
                <Th>Expires</Th>
                <Th>
                  <span className="sr-only">Actions</span>
                </Th>
              </tr>
            </thead>
            <tbody>
              {invitations.items.map((inv) => (
                <Tr key={inv.id}>
                  <Td>{inv.email}</Td>
                  <Td>{roleLabel(inv.role)}</Td>
                  <Td className="whitespace-nowrap text-secondary">
                    <RelativeTime at={inv.expires_at} />
                  </Td>
                  <Td className="text-right">
                    <RowActions
                      name={inv.email}
                      actions={[
                        {
                          label: "Revoke",
                          accessibleLabel: `Revoke the invitation for ${inv.email}`,
                          danger: true,
                          loading: revoke.isPending && revoke.variables === inv.id,
                          onSelect: () => {
                            revoke.mutate(inv.id);
                          },
                        },
                      ]}
                    />
                  </Td>
                </Tr>
              ))}
            </tbody>
          </Table>
          <div className="px-5 pb-4 empty:hidden">
            <LoadMore query={invitations} />
          </div>
        </>
      )}
    </Panel>
  );
}
