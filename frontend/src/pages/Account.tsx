import { useMutation, useQueryClient } from "@tanstack/react-query";
import { type SubmitEvent, useState } from "react";

import { client, type Schemas, unwrap } from "../api/client";
import { Tag } from "../components/Badge";
import { Button } from "../components/Button";
import { ConfirmDialog } from "../components/Dialog";
import { SelectField, TextField } from "../components/Field";
import { Details, PageHeader, Section, Table, Td, Th } from "../components/Layout";
import { LoadMore } from "../components/LoadMore";
import { SecretReveal } from "../components/SecretReveal";
import { EmptyState, ErrorState, InlineError, Loading } from "../components/States";
import { useToast } from "../components/Toast";
import { absoluteTime, relativeTime } from "../lib/format";
import { keys, usePaged } from "../lib/queries";
import { useSession, useTitle } from "../lib/session";

const expiries = [
  { value: "30", label: "30 days" },
  { value: "90", label: "90 days" },
  { value: "366", label: "One year" },
  { value: "", label: "Never" },
];

function When({ at, empty = "Never" }: { at: string | null; empty?: string }) {
  if (!at) return <span className="text-muted">{empty}</span>;
  return (
    <time dateTime={at} title={absoluteTime(at)}>
      {relativeTime(at)}
    </time>
  );
}

/** The signed-in user and their API tokens. */
export function Account() {
  useTitle("Account");
  const me = useSession();
  const queryClient = useQueryClient();
  const notify = useToast();
  const [name, setName] = useState("");
  const [expiry, setExpiry] = useState("90");
  const [issued, setIssued] = useState<string | null>(null);
  const [revoking, setRevoking] = useState<Schemas["Token"] | null>(null);
  const tokens = usePaged<Schemas["Token"]>(keys.tokens, (cursor) =>
    unwrap(client.GET("/api/v1/tokens", { params: { query: { limit: 100, cursor } } })),
  );
  const create = useMutation({
    mutationFn: () =>
      unwrap(
        client.POST("/api/v1/tokens", {
          body: { name: name.trim(), expires_in_days: expiry === "" ? null : Number(expiry) },
        }),
      ),
    onSuccess: async (data) => {
      setName("");
      setIssued(data.token);
      await queryClient.invalidateQueries({ queryKey: keys.tokens });
    },
  });
  const revoke = async (t: Schemas["Token"]) => {
    await unwrap(client.DELETE("/api/v1/tokens/{token_id}", { params: { path: { token_id: t.id } } }));
    await queryClient.invalidateQueries({ queryKey: keys.tokens });
    notify(`Revoked ${t.name}.`);
  };
  const submit = (e: SubmitEvent) => {
    e.preventDefault();
    if (name.trim()) create.mutate();
  };

  return (
    <>
      <PageHeader title="Account" description="Your profile and the API tokens that act as you." />
      <div className="space-y-6">
        <Section title="Profile" description="From your identity provider; change it there.">
          <Details
            items={[
              ["Name", me.user.name || null],
              ["Email", me.user.email],
              [
                "Instance role",
                me.user.is_instance_admin ? (
                  <Tag key="r" tone="info">
                    Instance administrator
                  </Tag>
                ) : (
                  "User"
                ),
              ],
              ["Last sign-in", <When key="l" at={me.user.last_login_at} />],
            ]}
          />
        </Section>
        <Section
          title="API tokens"
          description="For scripts and CI. A token can do everything you can; the nook CLI gets its own with nook login."
        >
          <div className="space-y-4">
            <form onSubmit={submit} className="flex flex-wrap items-end gap-3">
              <div className="min-w-56 flex-1">
                <TextField
                  label="Token name"
                  placeholder="ci-deploy"
                  value={name}
                  maxLength={100}
                  onChange={(e) => {
                    setName(e.target.value);
                  }}
                  required
                />
              </div>
              <div className="w-36">
                <SelectField
                  label="Expires"
                  value={expiry}
                  onChange={(e) => {
                    setExpiry(e.target.value);
                  }}
                >
                  {expiries.map((o) => (
                    <option key={o.label} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </SelectField>
              </div>
              <Button
                type="submit"
                variant="primary"
                loading={create.isPending}
                disabled={name.trim() === ""}
              >
                Create token
              </Button>
            </form>
            <InlineError error={create.error} />
            {tokens.isPending ? (
              <Loading label="Loading tokens" />
            ) : tokens.isError ? (
              <ErrorState error={tokens.error} onRetry={() => void tokens.refetch()} />
            ) : tokens.items.length === 0 ? (
              <EmptyState title="No API tokens" />
            ) : (
              <>
                <Table label="API tokens">
                  <thead>
                    <tr>
                      <Th>Name</Th>
                      <Th>Token</Th>
                      <Th>Created</Th>
                      <Th>Last used</Th>
                      <Th>Expires</Th>
                      <Th>
                        <span className="sr-only">Actions</span>
                      </Th>
                    </tr>
                  </thead>
                  <tbody>
                    {tokens.items.map((t) => (
                      <tr key={t.id}>
                        <Td className="font-medium">{t.name}</Td>
                        <Td>
                          <code className="text-xs text-muted">{t.prefix}...</code>
                        </Td>
                        <Td className="text-muted">
                          <When at={t.created_at} />
                        </Td>
                        <Td className="text-muted">
                          <When at={t.last_used_at} />
                        </Td>
                        <Td className="text-muted">
                          <When at={t.expires_at} />
                        </Td>
                        <Td className="text-right">
                          <Button
                            aria-label={`Revoke ${t.name}`}
                            size="sm"
                            variant="ghost"
                            onClick={() => {
                              setRevoking(t);
                            }}
                          >
                            Revoke
                          </Button>
                        </Td>
                      </tr>
                    ))}
                  </tbody>
                </Table>
                <LoadMore query={tokens} />
              </>
            )}
          </div>
        </Section>
      </div>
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
    </>
  );
}
