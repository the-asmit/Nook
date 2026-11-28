import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type SubmitEvent, useState } from "react";
import { Link } from "react-router";

import { client, type Schemas, unwrap } from "../../api/client";
import { Tag } from "../../components/Badge";
import { Button } from "../../components/Button";
import { ConfirmDialog, Dialog } from "../../components/Dialog";
import { Checkbox, TextField } from "../../components/Field";
import { Plus } from "../../components/Icons";
import { RoleNotice, Section, Table, Td, Th } from "../../components/Layout";
import { EmptyState, ErrorState, InlineError, Loading } from "../../components/States";
import { useToast } from "../../components/Toast";
import { absoluteTime, relativeTime } from "../../lib/format";
import { keys } from "../../lib/queries";
import { can, type Role } from "../../lib/roles";
import { useAppContext } from "./AppLayout";

const namePattern = /^[A-Za-z_][A-Za-z0-9_]*$/;

/** Why a variable name is not allowed, or "" (the server checks it too). */
export function nameError(name: string): string {
  if (name === "") return "Enter a name.";
  if (name.length > 128) return "At most 128 characters.";
  if (!namePattern.test(name)) return "Letters, digits and underscores; not starting with a digit.";
  if (name === "PORT" || name.startsWith("NOOK_")) return "PORT and NOOK_ names are reserved.";
  return "";
}

type Editing = { mode: "add" } | { mode: "edit"; variable: Schemas["EnvVar"] };

/**
 * Adds or changes one variable. A secret's current value is never shown
 * (the API does not return it) and a new one is typed into a masked field.
 */
export function VariableDialog({
  editing,
  role,
  onSave,
  onClose,
}: {
  editing: Editing;
  role: Role | undefined;
  onSave: (key: string, value: string, secret: boolean) => Promise<unknown>;
  onClose: () => void;
}) {
  const existing = editing.mode === "edit" ? editing.variable : null;
  const secrets = can(role, "manageSecrets");
  const [key, setKey] = useState(existing?.key ?? "");
  const [value, setValue] = useState(existing && !existing.secret ? (existing.value ?? "") : "");
  const [secret, setSecret] = useState(existing?.secret ?? false);
  const [touched, setTouched] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const keyProblem = existing ? "" : nameError(key);

  async function submit(e: SubmitEvent) {
    e.preventDefault();
    setTouched(true);
    if (keyProblem) return;
    setPending(true);
    setError(null);
    try {
      await onSave(key, value, secret);
      onClose();
    } catch (err) {
      setError(err);
      setPending(false);
    }
  }

  const formId = "variable-form";
  return (
    <Dialog
      title={existing ? `Edit ${existing.key}` : "Add a variable"}
      description="Saving releases a new deployment of the live image with the new environment."
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose} disabled={pending}>
            Cancel
          </Button>
          <Button type="submit" form={formId} variant="primary" loading={pending}>
            Save
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={(e) => void submit(e)} className="space-y-4" noValidate>
        <TextField
          label="Name"
          value={key}
          readOnly={existing !== null}
          onChange={(e) => {
            setKey(e.target.value);
          }}
          error={touched ? keyProblem : undefined}
          className="font-mono"
          autoComplete="off"
          spellCheck={false}
          maxLength={128}
          required
        />
        <TextField
          label="Value"
          type={secret ? "password" : "text"}
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
          }}
          placeholder={existing?.secret ? "Enter a new value (the current one is never shown)" : undefined}
          hint={secret ? "Encrypted at rest and never shown again." : undefined}
          className="font-mono"
          autoComplete="off"
          spellCheck={false}
        />
        <Checkbox
          label="Secret"
          description={
            secrets.allowed ? "Hide the value in the dashboard, the CLI and the API." : secrets.reason
          }
          checked={secret}
          disabled={!secrets.allowed || existing?.secret === true}
          onChange={(e) => {
            setSecret(e.target.checked);
          }}
        />
        <InlineError error={error} />
      </form>
    </Dialog>
  );
}

/** The app's environment variables, with role-aware editing. */
export function Environment() {
  const { ws, slug, role } = useAppContext();
  const queryClient = useQueryClient();
  const notify = useToast();
  const [editing, setEditing] = useState<Editing | null>(null);
  const [removing, setRemoving] = useState<Schemas["EnvVar"] | null>(null);
  const secrets = can(role, "manageSecrets");
  const path = { slug: ws, app: slug };

  const env = useQuery({
    queryKey: keys.env(ws, slug),
    queryFn: () => unwrap(client.GET("/api/v1/workspaces/{slug}/apps/{app}/env", { params: { path } })),
  });

  const applied = async (change: Schemas["EnvChange"]) => {
    queryClient.setQueryData(keys.env(ws, slug), { items: change.items });
    await queryClient.invalidateQueries({ queryKey: keys.deployments(ws, slug) });
    await queryClient.invalidateQueries({ queryKey: keys.app(ws, slug) });
    notify(
      change.deployment
        ? `Saved. Deployment #${change.deployment.number} releases the change.`
        : "Saved. It applies with the next deployment.",
    );
  };
  const save = useMutation({
    mutationFn: ({ key, value, secret }: { key: string; value: string; secret: boolean }) =>
      unwrap(
        client.PUT("/api/v1/workspaces/{slug}/apps/{app}/env", {
          params: { path },
          body: { vars: { [key]: value }, secret },
        }),
      ),
    onSuccess: applied,
  });
  const remove = async (key: string) => {
    const change = await unwrap(
      client.DELETE("/api/v1/workspaces/{slug}/apps/{app}/env/{key}", { params: { path: { ...path, key } } }),
    );
    await applied(change);
  };

  if (env.isPending) return <Loading label="Loading variables" />;
  if (env.isError) return <ErrorState error={env.error} onRetry={() => void env.refetch()} />;
  const items = env.data.items;
  const latest = save.data?.deployment;
  return (
    <Section
      title="Environment variables"
      description="Every change creates a new deployment: the same image with the new environment, no rebuild."
      actions={
        <Button
          variant="primary"
          icon={<Plus />}
          onClick={() => {
            setEditing({ mode: "add" });
          }}
        >
          Add variable
        </Button>
      }
    >
      <div className="space-y-4">
        {!secrets.allowed ? <RoleNotice>{secrets.reason} You can manage plain variables.</RoleNotice> : null}
        {latest ? (
          <p className="text-xs text-muted">
            Last change released as{" "}
            <Link
              to={`../deployments/${latest.number}`}
              relative="path"
              className="text-accent underline underline-offset-2"
            >
              deployment #{latest.number}
            </Link>
            .
          </p>
        ) : null}
        {items.length === 0 ? (
          <EmptyState title="No variables">
            <p>Variables are passed to the app&apos;s containers at start.</p>
          </EmptyState>
        ) : (
          <Table label="Environment variables">
            <thead>
              <tr>
                <Th>Name</Th>
                <Th>Value</Th>
                <Th>Updated</Th>
                <Th>
                  <span className="sr-only">Actions</span>
                </Th>
              </tr>
            </thead>
            <tbody>
              {items.map((v) => {
                const locked = v.secret && !secrets.allowed;
                return (
                  <tr key={v.key}>
                    <Td>
                      <code className="text-xs font-medium">{v.key}</code>
                    </Td>
                    <Td className="max-w-md">
                      {v.secret ? (
                        <span className="inline-flex items-center gap-2">
                          <span className="font-mono text-xs text-muted" aria-label="Hidden value">
                            ********
                          </span>
                          <Tag>secret</Tag>
                        </span>
                      ) : (
                        <code className="block truncate text-xs" title={v.value ?? ""}>
                          {v.value}
                        </code>
                      )}
                    </Td>
                    <Td className="whitespace-nowrap text-muted">
                      <time dateTime={v.updated_at} title={absoluteTime(v.updated_at)}>
                        {relativeTime(v.updated_at)}
                      </time>
                    </Td>
                    <Td className="text-right whitespace-nowrap">
                      <Button
                        aria-label={`Edit ${v.key}`}
                        size="sm"
                        variant="ghost"
                        disabled={locked}
                        title={locked ? secrets.reason : undefined}
                        onClick={() => {
                          setEditing({ mode: "edit", variable: v });
                        }}
                      >
                        Edit
                      </Button>
                      <Button
                        aria-label={`Remove ${v.key}`}
                        size="sm"
                        variant="ghost"
                        disabled={locked}
                        title={locked ? secrets.reason : undefined}
                        onClick={() => {
                          setRemoving(v);
                        }}
                      >
                        Remove
                      </Button>
                    </Td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        )}
      </div>
      {editing ? (
        <VariableDialog
          editing={editing}
          role={role}
          onSave={(key, value, secret) => save.mutateAsync({ key, value, secret })}
          onClose={() => {
            setEditing(null);
          }}
        />
      ) : null}
      {removing ? (
        <ConfirmDialog
          title={`Remove ${removing.key}?`}
          confirmLabel="Remove variable"
          onConfirm={() => remove(removing.key)}
          onClose={() => {
            setRemoving(null);
          }}
        >
          A new deployment releases the app without it.
        </ConfirmDialog>
      ) : null}
    </Section>
  );
}
