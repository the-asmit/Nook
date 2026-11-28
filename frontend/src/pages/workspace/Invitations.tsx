import { useMutation, useQueryClient } from "@tanstack/react-query";
import { type SubmitEvent, useState } from "react";

import { client, type Schemas, unwrap } from "../../api/client";
import { Button } from "../../components/Button";
import { SelectField, TextField } from "../../components/Field";
import { RoleNotice, Section, Table, Td, Th } from "../../components/Layout";
import { LoadMore } from "../../components/LoadMore";
import { EmptyState, ErrorState, InlineError, Loading } from "../../components/States";
import { useToast } from "../../components/Toast";
import { absoluteTime, relativeTime } from "../../lib/format";
import { keys, usePaged } from "../../lib/queries";
import { can, type Role } from "../../lib/roles";
import { useWorkspaceContext } from "./WorkspaceLayout";

/** Open invitations; inviting and revoking (admins and owners). */
export function Invitations() {
  const workspace = useWorkspaceContext();
  const queryClient = useQueryClient();
  const notify = useToast();
  const invite = can(workspace.role, "invite");
  const owner = can(workspace.role, "grantOwner");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Role>("member");
  const invitations = usePaged<Schemas["Invitation"]>(
    keys.invitations(workspace.slug),
    (cursor) =>
      unwrap(
        client.GET("/api/v1/workspaces/{slug}/invitations", {
          params: { path: { slug: workspace.slug }, query: { limit: 100, cursor } },
        }),
      ),
    { enabled: invite.allowed },
  );
  const create = useMutation({
    mutationFn: () =>
      unwrap(
        client.POST("/api/v1/workspaces/{slug}/invitations", {
          params: { path: { slug: workspace.slug } },
          body: { email: email.trim(), role },
        }),
      ),
    onSuccess: async (inv) => {
      setEmail("");
      await queryClient.invalidateQueries({ queryKey: keys.invitations(workspace.slug) });
      notify(`Invited ${inv.email}. They join at their next sign-in.`);
    },
  });
  const revoke = useMutation({
    mutationFn: (id: string) =>
      unwrap(
        client.DELETE("/api/v1/workspaces/{slug}/invitations/{invitation_id}", {
          params: { path: { slug: workspace.slug, invitation_id: id } },
        }),
      ),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: keys.invitations(workspace.slug) });
      notify("Invitation revoked.");
    },
  });

  if (!invite.allowed) return <RoleNotice>{invite.reason}</RoleNotice>;
  const submit = (e: SubmitEvent) => {
    e.preventDefault();
    if (email.trim()) create.mutate();
  };
  return (
    <div className="space-y-6">
      <Section
        title="Invite someone"
        description="An invitation lets that email sign in and join, even from another domain."
      >
        <form onSubmit={submit} className="flex flex-wrap items-end gap-3">
          <div className="min-w-64 flex-1">
            <TextField
              label="Email"
              type="email"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
              }}
              autoComplete="off"
              required
            />
          </div>
          <div className="w-36">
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
          </div>
          <Button type="submit" variant="primary" loading={create.isPending} disabled={email.trim() === ""}>
            Send invitation
          </Button>
        </form>
        <div className="mt-3">
          <InlineError error={create.error} />
        </div>
      </Section>
      {invitations.isPending ? (
        <Loading label="Loading invitations" />
      ) : invitations.isError ? (
        <ErrorState error={invitations.error} onRetry={() => void invitations.refetch()} />
      ) : invitations.items.length === 0 ? (
        <EmptyState title="No open invitations" />
      ) : (
        <>
          <InlineError error={revoke.error} />
          <Table label="Open invitations">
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
                <tr key={inv.id}>
                  <Td>{inv.email}</Td>
                  <Td className="capitalize">{inv.role}</Td>
                  <Td className="text-muted">
                    <time dateTime={inv.expires_at} title={absoluteTime(inv.expires_at)}>
                      {relativeTime(inv.expires_at)}
                    </time>
                  </Td>
                  <Td className="text-right">
                    <Button
                      aria-label={`Revoke the invitation for ${inv.email}`}
                      size="sm"
                      variant="ghost"
                      loading={revoke.isPending && revoke.variables === inv.id}
                      onClick={() => {
                        revoke.mutate(inv.id);
                      }}
                    >
                      Revoke
                    </Button>
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
          <LoadMore query={invitations} />
        </>
      )}
    </div>
  );
}
