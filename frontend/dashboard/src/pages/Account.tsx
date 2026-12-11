import {
  Table,
  Presence,
  Button,
  ConfirmDialog,
  Details,
  Dialog,
  EmptyState,
  ErrorState,
  Icon,
  InlineError,
  LoadMore,
  PageHeader,
  Panel,
  Plus,
  RelativeTime,
  timeUntil,
  SecretReveal,
  SelectField,
  SkeletonTable,
  StatusLabel,
  Td,
  TextField,
  Th,
  Tr,
  TriangleAlert,
  useToast,
  RowActions,
} from "@nook/ui";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { type SubmitEvent, useState } from "react";

import { client, type Schemas, unwrap } from "../api/client";
import { keys, usePaged } from "../lib/queries";
import { useSession, useTitle } from "../lib/session";
import type { Status } from "../lib/status";

const expiries = [
  { value: "30", label: "30 days" },
  { value: "90", label: "90 days" },
  { value: "366", label: "One year" },
  { value: "", label: "Never" },
];

const week = 7 * 24 * 3600 * 1000;

/** A token's expiry as a status: never, expired, soon or later. */
export function tokenExpiry(t: Schemas["Token"], now: number): Status {
  if (!t.expires_at) {
    return { label: "Never expires", tone: "warn", detail: "It stays valid until someone revokes it" };
  }
  const left = Date.parse(t.expires_at) - now;
  if (left <= 0) return { label: "Expired", tone: "off" };
  const when = `Expires ${timeUntil(t.expires_at, now)}`;
  return left < week
    ? { label: when, tone: "warn", detail: "Create a replacement before it stops working" }
    : { label: when, tone: "ok" };
}

/** Creates an API token and hands the secret to onCreated (shown once). */
function CreateTokenDialog({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: (token: string) => void;
}) {
  const queryClient = useQueryClient();
  const [name, setName] = useState("");
  const [expiry, setExpiry] = useState("90");
  const create = useMutation({
    mutationFn: () =>
      unwrap(
        client.POST("/api/v1/tokens", {
          body: { name: name.trim(), expires_in_days: expiry === "" ? null : Number(expiry) },
        }),
      ),
    onSuccess: async (data) => {
      await queryClient.invalidateQueries({ queryKey: keys.tokens });
      onCreated(data.token);
    },
  });
  const submit = (e: SubmitEvent) => {
    e.preventDefault();
    if (name.trim()) create.mutate();
  };
  return (
    <Dialog
      title="Create an API token"
      description="For scripts and CI. The token can do everything you can, until it expires or you revoke it."
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button
            type="submit"
            form="api-token-form"
            variant="primary"
            loading={create.isPending}
            disabled={name.trim() === ""}
          >
            Create token
          </Button>
        </>
      }
    >
      <form id="api-token-form" onSubmit={submit} className="space-y-4">
        <TextField
          label="Name"
          hint="Where it is used, such as ci-deploy"
          value={name}
          maxLength={100}
          onChange={(e) => {
            setName(e.target.value);
          }}
          required
        />
        <SelectField
          label="Expires"
          hint={expiry === "" ? "A token that never expires stays valid if it leaks" : undefined}
          value={expiry}
          onChange={(e) => {
            setExpiry(e.target.value);
          }}
        >
          {expiries.map((o) => (
            <option key={o.label} value={o.value}>
              {o.label === "Never" ? "Never (not recommended)" : `In ${o.label.toLowerCase()}`}
            </option>
          ))}
        </SelectField>
        <InlineError error={create.error} />
      </form>
    </Dialog>
  );
}

/** The signed-in user and their API tokens. */
export function Account() {
  useTitle("Account");
  const me = useSession();
  const queryClient = useQueryClient();
  const notify = useToast();
  const [creating, setCreating] = useState(false);
  const [issued, setIssued] = useState<string | null>(null);
  const [revoking, setRevoking] = useState<Schemas["Token"] | null>(null);
  const tokens = usePaged<Schemas["Token"]>(keys.tokens, (cursor) =>
    unwrap(client.GET("/api/v1/tokens", { params: { query: { limit: 100, cursor } } })),
  );
  const revoke = async (t: Schemas["Token"]) => {
    await unwrap(client.DELETE("/api/v1/tokens/{token_id}", { params: { path: { token_id: t.id } } }));
    await queryClient.invalidateQueries({ queryKey: keys.tokens });
    notify(`Revoked ${t.name}`);
  };
  // Judged at the time the list was fetched (rendering stays pure).
  const now = tokens.dataUpdatedAt;
  const forever = tokens.items.filter((t) => !t.expires_at).length;

  return (
    <>
      <PageHeader
        title="Account"
        description="Your profile and the API tokens that act as you"
        actions={
          <Button
            variant="primary"
            onClick={() => {
              setCreating(true);
            }}
          >
            <Icon icon={Plus} />
            Create API token
          </Button>
        }
      />
      <div className="space-y-6">
        <Panel title="Profile" description="From your identity provider; change it there">
          <Details
            columns={4}
            items={[
              ["Name", me.user.name || null],
              ["Email", me.user.email],
              ["Instance role", me.user.is_instance_admin ? "Instance admin" : "User"],
              ["Last sign-in", <RelativeTime key="l" at={me.user.last_login_at} />],
            ]}
          />
        </Panel>
        {tokens.isPending ? (
          <SkeletonTable label="Loading tokens" columns={5} rows={2} />
        ) : tokens.isError ? (
          <ErrorState error={tokens.error} onRetry={() => void tokens.refetch()} />
        ) : tokens.items.length === 0 ? (
          <EmptyState title="No API tokens">
            <p>
              Create one for scripts and CI, and send it as Authorization: Bearer. The nook CLI does not need
              one: nook login signs it in.
            </p>
          </EmptyState>
        ) : (
          <Panel
            title="API tokens"
            description="For scripts and CI. The nook CLI gets its own with nook login."
            flush
          >
            {forever > 0 ? (
              <div className="flex gap-3 border-b border-line bg-warn-surface px-5 py-3 text-sm text-fg">
                <Icon icon={TriangleAlert} className="mt-0.5 text-warn" />
                <p>
                  {forever === 1 ? "One token never expires" : `${forever} tokens never expire`}. If one leaks
                  it works until someone notices, so replace it with one that expires.
                </p>
              </div>
            ) : null}
            <Table flush label="API tokens">
              <thead>
                <tr>
                  <Th>Name</Th>
                  <Th>Expiry</Th>
                  <Th>Created</Th>
                  <Th>Last used</Th>
                  <Th>
                    <span className="sr-only">Actions</span>
                  </Th>
                </tr>
              </thead>
              <tbody>
                {tokens.items.map((t) => (
                  <Tr key={t.id}>
                    <Td>
                      <div className="font-medium">{t.name}</div>
                      <div className="mt-0.5 font-mono text-xs text-muted">{t.prefix}...</div>
                    </Td>
                    <Td className="whitespace-nowrap">
                      <StatusLabel status={tokenExpiry(t, now)} />
                    </Td>
                    <Td className="whitespace-nowrap text-secondary">
                      <RelativeTime at={t.created_at} />
                    </Td>
                    <Td className="whitespace-nowrap text-secondary">
                      <RelativeTime at={t.last_used_at} />
                    </Td>
                    <Td className="text-right">
                      <RowActions
                        name={t.name}
                        actions={[
                          {
                            label: "Revoke",
                            danger: true,
                            onSelect: () => {
                              setRevoking(t);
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
              <LoadMore query={tokens} />
            </div>
          </Panel>
        )}
      </div>
      <Presence>
        {creating ? (
          <CreateTokenDialog
            onClose={() => {
              setCreating(false);
            }}
            onCreated={(token) => {
              setCreating(false);
              setIssued(token);
            }}
          />
        ) : null}
      </Presence>
      <Presence>
        {issued ? (
          <SecretReveal
            title="Token created"
            label="API token"
            secret={issued}
            note="Use it as a Bearer token: Authorization: Bearer <token>. Store it in your CI's secret store."
            onClose={() => {
              setIssued(null);
            }}
          />
        ) : null}
      </Presence>
      <Presence>
        {revoking ? (
          <ConfirmDialog
            title={`Revoke ${revoking.name}?`}
            confirmLabel="Revoke token"
            onConfirm={() => revoke(revoking)}
            onClose={() => {
              setRevoking(null);
            }}
          >
            Anything using it stops working at once.
          </ConfirmDialog>
        ) : null}
      </Presence>
    </>
  );
}
