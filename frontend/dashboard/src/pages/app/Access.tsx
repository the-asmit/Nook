import {
  absoluteTime,
  Button,
  ErrorState,
  InlineError,
  SkeletonPanel,
  Panel,
  relativeTime,
  RoleNotice,
  Table,
  Td,
  TextField,
  Th,
  Tr,
  useToast,
  RowActions,
} from "@nook/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type SubmitEvent, useState } from "react";

import { AccessHelp } from "../../components/help";
import { client, type Schemas, unwrap } from "../../api/client";
import { keys } from "../../lib/queries";
import { can } from "../../lib/roles";
import { useAppContext } from "./AppLayout";

type Mode = Schemas["Access"]["mode"];

const modes: { value: Mode; label: string; description: string }[] = [
  { value: "workspace", label: "Workspace", description: "Members of the workspace, plus the emails below" },
  {
    value: "restricted",
    label: "Restricted",
    description: "Workspace admins and owners, plus the emails below",
  },
  { value: "public", label: "Public", description: "Anyone with the link, without signing in" },
];

/** Splits pasted emails on commas, spaces and new lines. */
export function parseEmails(input: string): string[] {
  return Array.from(
    new Set(
      input
        .split(/[\s,;]+/)
        .map((e) => e.trim())
        .filter(Boolean),
    ),
  );
}

/** Who can open the app: the mode and email grants (admins and owners). */
export function Access() {
  const { ws, slug, role } = useAppContext();
  const queryClient = useQueryClient();
  const notify = useToast();
  const allowed = can(role, "manageAccess");
  const path = { slug: ws, app: slug };
  const [emails, setEmails] = useState("");

  const access = useQuery({
    queryKey: keys.access(ws, slug),
    queryFn: () => unwrap(client.GET("/api/v1/workspaces/{slug}/apps/{app}/access", { params: { path } })),
  });
  const updated = async (data: Schemas["Access"], message: string) => {
    queryClient.setQueryData(keys.access(ws, slug), data);
    await queryClient.invalidateQueries({ queryKey: keys.app(ws, slug) });
    notify(message);
  };
  const setMode = useMutation({
    mutationFn: (mode: Mode) =>
      unwrap(client.PUT("/api/v1/workspaces/{slug}/apps/{app}/access", { params: { path }, body: { mode } })),
    onSuccess: (data) => updated(data, `Access set to ${data.mode}`),
  });
  // Optimistic: the chosen mode shows at once (set in the change handler,
  // so React renders it) and reverts to the server's if it is refused.
  const [chosen, setChosen] = useState<Mode | null>(null);
  const choose = (mode: Mode) => {
    setChosen(mode);
    setMode.mutate(mode, {
      onSettled: () => {
        setChosen(null);
      },
    });
  };
  const grant = useMutation({
    mutationFn: (list: string[]) =>
      unwrap(
        client.POST("/api/v1/workspaces/{slug}/apps/{app}/access/grants", {
          params: { path },
          body: { emails: list },
        }),
      ),
    onSuccess: async (data, list) => {
      setEmails("");
      await updated(
        data,
        list.length === 1 ? `Granted access to ${list[0] ?? ""}` : `Granted access to ${list.length} emails`,
      );
    },
  });
  const revoke = useMutation({
    mutationFn: (email: string) =>
      unwrap(
        client.DELETE("/api/v1/workspaces/{slug}/apps/{app}/access/grants/{email}", {
          params: { path: { ...path, email } },
        }),
      ),
    onSuccess: (data, email) => updated(data, `Revoked access for ${email}`),
  });

  if (access.isPending) return <SkeletonPanel label="Loading access" />;
  if (access.isError) return <ErrorState error={access.error} onRetry={() => void access.refetch()} />;
  const a = access.data;
  const mode = chosen ?? a.mode;

  const submit = (e: SubmitEvent) => {
    e.preventDefault();
    const list = parseEmails(emails);
    if (list.length > 0) grant.mutate(list);
  };

  return (
    <div className="space-y-6">
      <Panel
        title="Who can open the app"
        help={<AccessHelp />}
        description="Visitors sign in with the identity provider; access is checked on every visit"
      >
        <fieldset disabled={!allowed.allowed || setMode.isPending} className="space-y-2">
          <legend className="sr-only">Access mode</legend>
          {modes.map((m) => {
            const unavailable = m.value === "public" && !a.public_allowed;
            return (
              <label
                key={m.value}
                className={`flex cursor-pointer items-start gap-3 rounded-md border px-3 py-2.5 ${
                  mode === m.value
                    ? "nook-corner border-fg bg-surface shadow-card"
                    : "border-line bg-surface hover:border-line-strong"
                } ${unavailable ? "cursor-not-allowed opacity-60" : ""}`}
              >
                <input
                  type="radio"
                  name="access-mode"
                  aria-labelledby={`mode-${m.value}`}
                  aria-describedby={`mode-${m.value}-description`}
                  value={m.value}
                  checked={mode === m.value}
                  disabled={unavailable}
                  onChange={() => {
                    choose(m.value);
                  }}
                  className="mt-1 accent-accent"
                />
                <span>
                  <span id={`mode-${m.value}`} className="block font-medium">
                    {m.label}
                  </span>
                  <span id={`mode-${m.value}-description`} className="block text-xs text-muted">
                    {unavailable ? "This Nook installation does not allow public apps" : m.description}
                  </span>
                </span>
              </label>
            );
          })}
        </fieldset>
        {a.effective !== a.mode ? (
          <p className="mt-3 text-sm text-secondary">
            Public apps are not allowed here, so the {a.effective} policy applies.
          </p>
        ) : null}
        <div className="mt-3 space-y-2 empty:hidden">
          {!allowed.allowed ? <RoleNotice>{allowed.reason}</RoleNotice> : null}
          <InlineError error={setMode.error} />
        </div>
      </Panel>

      <Panel
        title="Email grants"
        description="People who can open the app whether or not they have a Nook account. Separate several emails with commas or spaces."
      >
        <div className="space-y-4">
          {allowed.allowed ? (
            <form onSubmit={submit} className="flex flex-wrap items-end gap-2">
              <div className="min-w-64 flex-1">
                <TextField
                  label="Emails"
                  value={emails}
                  onChange={(e) => {
                    setEmails(e.target.value);
                  }}
                  placeholder="alex@example.com"
                  autoComplete="off"
                />
              </div>
              <Button
                type="submit"
                variant="primary"
                loading={grant.isPending}
                disabled={parseEmails(emails).length === 0}
              >
                Grant access
              </Button>
            </form>
          ) : null}
          <InlineError error={grant.error ?? revoke.error} />
          {a.grants.length === 0 ? (
            <p className="text-base text-secondary">
              No one has been granted access by email yet. Grants suit guests who are not members of the
              workspace.
            </p>
          ) : (
            <Table label="Email grants">
              <thead>
                <tr>
                  <Th>Email</Th>
                  <Th>Granted</Th>
                  <Th>
                    <span className="sr-only">Actions</span>
                  </Th>
                </tr>
              </thead>
              <tbody>
                {a.grants.map((g) => (
                  <Tr key={g.email}>
                    <Td>{g.email}</Td>
                    <Td className="text-muted">
                      <time dateTime={g.created_at} title={absoluteTime(g.created_at)}>
                        {relativeTime(g.created_at)}
                      </time>
                    </Td>
                    <Td className="text-right">
                      {allowed.allowed ? (
                        <RowActions
                          name={g.email}
                          actions={[
                            {
                              label: "Revoke",
                              danger: true,
                              loading: revoke.isPending && revoke.variables === g.email,
                              onSelect: () => {
                                revoke.mutate(g.email);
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
        </div>
      </Panel>
    </div>
  );
}
