import {
  Table,
  Presence,
  Button,
  Dialog,
  EmptyState,
  ErrorState,
  Filter,
  Icon,
  InlineError,
  LoadMore,
  PageHeader,
  Panel,
  Plus,
  RelativeTime,
  SecretReveal,
  SelectField,
  SkeletonTable,
  StatusLabel,
  Td,
  TextField,
  Th,
  Tr,
  useToast,
  RowActions,
} from "@nook/ui";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { type SubmitEvent, useState } from "react";

import { JoinTokenHelp } from "../../components/help";
import { client, type Schemas, unwrap } from "../../api/client";
import { keys, usePaged } from "../../lib/queries";
import type { Status } from "../../lib/status";

const lifetimes = [
  { value: "3600", label: "1 hour" },
  { value: "86400", label: "1 day" },
  { value: "604800", label: "7 days" },
];

type TokenState = "active" | "used" | "expired" | "revoked";

/** Where a join token is in its life, judged at `now`. */
export function tokenState(t: Schemas["JoinToken"], now: number): TokenState {
  if (t.revoked_at) return "revoked";
  if (t.uses >= t.max_uses) return "used";
  if (Date.parse(t.expires_at) <= now) return "expired";
  return "active";
}

const states: Record<TokenState, Status> = {
  active: { label: "Active", tone: "ok" },
  used: { label: "Used up", tone: "off" },
  expired: { label: "Expired", tone: "off" },
  revoked: { label: "Revoked", tone: "off" },
};

/** Creates a join token and hands its command to onCreated. */
function CreateDialog({ onClose, onCreated }: { onClose: () => void; onCreated: (command: string) => void }) {
  const queryClient = useQueryClient();
  const [uses, setUses] = useState("1");
  const [lifetime, setLifetime] = useState("3600");
  const create = useMutation({
    mutationFn: () =>
      unwrap(
        client.POST("/api/v1/join-tokens", {
          body: { max_uses: Number(uses), expires_in_seconds: Number(lifetime) },
        }),
      ),
    onSuccess: async (data) => {
      await queryClient.invalidateQueries({ queryKey: keys.joinTokens });
      onCreated(data.join_command);
    },
  });
  const submit = (e: SubmitEvent) => {
    e.preventDefault();
    create.mutate();
  };
  return (
    <Dialog
      title="Create a join token"
      description="Its command makes a Linux machine with Docker a worker node. The agent checks the CA hash before it sends the token."
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" form="join-token-form" variant="primary" loading={create.isPending}>
            Create join token
          </Button>
        </>
      }
    >
      <form id="join-token-form" onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
        <TextField
          label="Uses"
          hint="How many nodes may join with it"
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
        <div className="sm:col-span-2">
          <InlineError error={create.error} />
        </div>
      </form>
    </Dialog>
  );
}

/** Join tokens for new worker nodes; the ready-to-run command is shown once. */
export function JoinTokens() {
  const queryClient = useQueryClient();
  const notify = useToast();
  const [creating, setCreating] = useState(false);
  const [command, setCommand] = useState<string | null>(null);
  const [filter, setFilter] = useState<TokenState>("active");
  const tokens = usePaged<Schemas["JoinToken"]>(keys.joinTokens, (cursor) =>
    unwrap(client.GET("/api/v1/join-tokens", { params: { query: { limit: 100, cursor } } })),
  );
  const revoke = useMutation({
    mutationFn: (id: string) =>
      unwrap(client.DELETE("/api/v1/join-tokens/{token_id}", { params: { path: { token_id: id } } })),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: keys.joinTokens });
      notify("Join token revoked");
    },
  });
  // Judged at the time the list was fetched (rendering stays pure).
  const now = tokens.dataUpdatedAt;
  const counts: Record<TokenState, number> = { active: 0, used: 0, expired: 0, revoked: 0 };
  for (const t of tokens.items) counts[tokenState(t, now)]++;
  const shown = tokens.items.filter((t) => tokenState(t, now) === filter);

  return (
    <>
      <PageHeader
        title="Join tokens"
        meta={<JoinTokenHelp />}
        description="One-time credentials that let a new machine join as a worker node"
        actions={
          <Button
            variant="primary"
            onClick={() => {
              setCreating(true);
            }}
          >
            <Icon icon={Plus} />
            Create join token
          </Button>
        }
      />
      {tokens.isPending ? (
        <SkeletonTable label="Loading join tokens" columns={5} rows={2} />
      ) : tokens.isError ? (
        <ErrorState error={tokens.error} onRetry={() => void tokens.refetch()} />
      ) : tokens.items.length === 0 ? (
        <EmptyState title="No join tokens yet" art="keys">
          <p>
            Create one to add a worker node. Its command runs on the new machine and is shown only once, so
            copy it then.
          </p>
        </EmptyState>
      ) : (
        <Panel
          title="Tokens"
          actions={
            <Filter
              label="Show tokens"
              value={filter}
              onChange={setFilter}
              options={(Object.keys(states) as TokenState[]).map((s) => ({
                value: s,
                label: states[s].label,
                count: counts[s],
              }))}
            />
          }
          flush
        >
          <div className="px-5 empty:hidden">
            <InlineError error={revoke.error} />
          </div>
          {shown.length === 0 ? (
            <p className="px-5 py-5 text-base text-secondary">
              {filter === "active"
                ? "No active tokens. Create one when you add the next node."
                : `No ${states[filter].label.toLowerCase()} tokens.`}
            </p>
          ) : (
            <Table flush label="Join tokens">
              <thead>
                <tr>
                  <Th>Token</Th>
                  <Th>Status</Th>
                  <Th>Uses</Th>
                  <Th>Created</Th>
                  <Th>{filter === "revoked" ? "Revoked" : filter === "used" ? "Last used" : "Expires"}</Th>
                  <Th>
                    <span className="sr-only">Actions</span>
                  </Th>
                </tr>
              </thead>
              <tbody>
                {shown.map((t) => (
                  <Tr key={t.id}>
                    <Td>
                      <span className="font-mono text-xs">{t.prefix}...</span>
                    </Td>
                    <Td className="whitespace-nowrap">
                      <StatusLabel status={states[tokenState(t, now)]} />
                    </Td>
                    <Td>
                      {t.uses} of {t.max_uses}
                    </Td>
                    <Td className="whitespace-nowrap text-secondary">
                      <RelativeTime at={t.created_at} />
                    </Td>
                    <Td className="whitespace-nowrap text-secondary">
                      <RelativeTime
                        at={
                          filter === "revoked"
                            ? t.revoked_at
                            : filter === "used"
                              ? t.last_used_at
                              : t.expires_at
                        }
                      />
                    </Td>
                    <Td className="text-right">
                      {filter === "active" ? (
                        <RowActions
                          name={t.prefix}
                          actions={[
                            {
                              label: "Revoke",
                              danger: true,
                              loading: revoke.isPending && revoke.variables === t.id,
                              onSelect: () => {
                                revoke.mutate(t.id);
                              },
                            },
                          ]}
                        />
                      ) : null}
                    </Td>
                  </Tr>
                ))}
              </tbody>
            </Table>
          )}
          <div className="px-5 pb-4 empty:hidden">
            <LoadMore query={tokens} />
          </div>
        </Panel>
      )}
      <Presence>
        {creating ? (
          <CreateDialog
            onClose={() => {
              setCreating(false);
            }}
            onCreated={(c) => {
              setCreating(false);
              setFilter("active");
              setCommand(c);
            }}
          />
        ) : null}
      </Presence>
      <Presence>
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
      </Presence>
    </>
  );
}
