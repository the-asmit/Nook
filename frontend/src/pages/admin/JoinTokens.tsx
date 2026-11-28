import { useMutation, useQueryClient } from "@tanstack/react-query";
import { type SubmitEvent, useState } from "react";

import { client, type Schemas, unwrap } from "../../api/client";
import { StatusBadge } from "../../components/Badge";
import { Button } from "../../components/Button";
import { SelectField, TextField } from "../../components/Field";
import { Section, Table, Td, Th } from "../../components/Layout";
import { LoadMore } from "../../components/LoadMore";
import { SecretReveal } from "../../components/SecretReveal";
import { EmptyState, ErrorState, InlineError, Loading } from "../../components/States";
import { useToast } from "../../components/Toast";
import { absoluteTime, relativeTime } from "../../lib/format";
import type { Status } from "../../lib/status";
import { keys, usePaged } from "../../lib/queries";

const lifetimes = [
  { value: "3600", label: "1 hour" },
  { value: "86400", label: "1 day" },
  { value: "604800", label: "7 days" },
];

function tokenStatus(t: Schemas["JoinToken"], now: number): Status {
  if (t.revoked_at) return { label: "Revoked", tone: "neutral" };
  if (t.uses >= t.max_uses) return { label: "Used up", tone: "neutral" };
  if (Date.parse(t.expires_at) <= now) return { label: "Expired", tone: "neutral" };
  return { label: "Active", tone: "success" };
}

/** Join tokens for new worker nodes; the ready-to-run command is shown once. */
export function JoinTokens() {
  const queryClient = useQueryClient();
  const notify = useToast();
  const [uses, setUses] = useState("1");
  const [lifetime, setLifetime] = useState("3600");
  const [command, setCommand] = useState<string | null>(null);
  const tokens = usePaged<Schemas["JoinToken"]>(keys.joinTokens, (cursor) =>
    unwrap(client.GET("/api/v1/join-tokens", { params: { query: { limit: 100, cursor } } })),
  );
  const create = useMutation({
    mutationFn: () =>
      unwrap(
        client.POST("/api/v1/join-tokens", {
          body: { max_uses: Number(uses), expires_in_seconds: Number(lifetime) },
        }),
      ),
    onSuccess: async (data) => {
      setCommand(data.join_command);
      await queryClient.invalidateQueries({ queryKey: keys.joinTokens });
    },
  });
  const revoke = useMutation({
    mutationFn: (id: string) =>
      unwrap(client.DELETE("/api/v1/join-tokens/{token_id}", { params: { path: { token_id: id } } })),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: keys.joinTokens });
      notify("Join token revoked.");
    },
  });
  const submit = (e: SubmitEvent) => {
    e.preventDefault();
    create.mutate();
  };
  // Judged at the time the list was fetched (rendering stays pure).
  const now = tokens.dataUpdatedAt;
  return (
    <div className="space-y-6">
      <Section
        title="Create a join token"
        description="Run the command on a machine with Docker to make it a worker node. The agent checks the CA hash before it sends the token."
      >
        <form onSubmit={submit} className="flex flex-wrap items-end gap-3">
          <div className="w-32">
            <TextField
              label="Uses"
              type="number"
              min={1}
              max={1000}
              inputMode="numeric"
              value={uses}
              onChange={(e) => {
                setUses(e.target.value);
              }}
              required
            />
          </div>
          <div className="w-36">
            <SelectField
              label="Valid for"
              value={lifetime}
              onChange={(e) => {
                setLifetime(e.target.value);
              }}
            >
              {lifetimes.map((l) => (
                <option key={l.value} value={l.value}>
                  {l.label}
                </option>
              ))}
            </SelectField>
          </div>
          <Button type="submit" variant="primary" loading={create.isPending}>
            Create join token
          </Button>
        </form>
        <div className="mt-3">
          <InlineError error={create.error} />
        </div>
      </Section>
      {tokens.isPending ? (
        <Loading label="Loading join tokens" />
      ) : tokens.isError ? (
        <ErrorState error={tokens.error} onRetry={() => void tokens.refetch()} />
      ) : tokens.items.length === 0 ? (
        <EmptyState title="No join tokens" />
      ) : (
        <>
          <InlineError error={revoke.error} />
          <Table label="Join tokens">
            <thead>
              <tr>
                <Th>Token</Th>
                <Th>Status</Th>
                <Th>Uses</Th>
                <Th>Created</Th>
                <Th>Expires</Th>
                <Th>
                  <span className="sr-only">Actions</span>
                </Th>
              </tr>
            </thead>
            <tbody>
              {tokens.items.map((t) => {
                const status = tokenStatus(t, now);
                return (
                  <tr key={t.id}>
                    <Td>
                      <code className="text-xs">{t.prefix}...</code>
                    </Td>
                    <Td>
                      <StatusBadge status={status} />
                    </Td>
                    <Td>
                      {t.uses} of {t.max_uses}
                    </Td>
                    <Td className="text-muted">
                      <time dateTime={t.created_at} title={absoluteTime(t.created_at)}>
                        {relativeTime(t.created_at)}
                      </time>
                    </Td>
                    <Td className="text-muted">
                      <time dateTime={t.expires_at} title={absoluteTime(t.expires_at)}>
                        {relativeTime(t.expires_at)}
                      </time>
                    </Td>
                    <Td className="text-right">
                      {status.label === "Active" ? (
                        <Button
                          aria-label={`Revoke ${t.prefix}`}
                          size="sm"
                          variant="ghost"
                          loading={revoke.isPending && revoke.variables === t.id}
                          onClick={() => {
                            revoke.mutate(t.id);
                          }}
                        >
                          Revoke
                        </Button>
                      ) : null}
                    </Td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
          <LoadMore query={tokens} />
        </>
      )}
      {command ? (
        <SecretReveal
          title="Join token created"
          label="Join command"
          secret={command}
          note="Run it on the new node as the user that runs nook-agent. It contains the token, so treat it like a password."
          onClose={() => {
            setCommand(null);
          }}
        />
      ) : null}
    </div>
  );
}
