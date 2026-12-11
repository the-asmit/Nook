import {
  Table,
  Button,
  bytes,
  ErrorState,
  InlineError,
  LoadMore,
  Meter,
  PageHeader,
  Panel,
  SkeletonTable,
  Tag,
  Td,
  TextField,
  Th,
  Tr,
  useToast,
  RowActions,
} from "@nook/ui";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { type SubmitEvent, useId, useState } from "react";

import { QuotaHelp } from "../../components/help";
import { client, type Schemas, unwrap } from "../../api/client";
import { keys, usePaged } from "../../lib/queries";

type Row = Schemas["WorkspaceUsage"];

const count = (n: number) => String(n);
const megabytes = (n: number) => bytes(n * 1024 * 1024);

// The editable limits; memory is entered in MB but shown in readable units.
const limits = [
  { key: "apps", label: "Apps", unit: "", show: count, max: 10000 },
  { key: "memory", label: "Memory", unit: " in MB", show: megabytes, max: 10485760 },
  { key: "databases", label: "Databases", unit: "", show: count, max: 1000 },
  { key: "builds", label: "Concurrent builds", unit: "", show: count, max: 100 },
] as const;

type LimitKey = (typeof limits)[number]["key"];

/** The quota's limit and the current usage for one column. */
function figures(row: Row, key: LimitKey): { used: number; limit: number } {
  const q = row.quota;
  const u = row.usage;
  switch (key) {
    case "apps":
      return { used: u.apps, limit: q.max_apps };
    case "memory":
      return { used: u.memory_mb, limit: q.max_memory_mb };
    case "databases":
      return { used: u.databases, limit: q.max_databases ?? 0 };
    case "builds":
      return { used: u.builds, limit: q.max_concurrent_builds };
  }
}

/** One workspace: usage against limits, or the limits as inputs while editing. */
function QuotaRow({ row }: { row: Row }) {
  const queryClient = useQueryClient();
  const notify = useToast();
  const formId = useId();
  const [editing, setEditing] = useState(false);
  const initial = () =>
    Object.fromEntries(limits.map((l) => [l.key, String(figures(row, l.key).limit)])) as Record<
      LimitKey,
      string
    >;
  const [form, setForm] = useState(initial);
  const save = useMutation({
    mutationFn: () =>
      unwrap(
        client.PUT("/api/v1/admin/workspaces/{slug}/quota", {
          params: { path: { slug: row.slug } },
          body: {
            max_apps: Number(form.apps),
            max_concurrent_builds: Number(form.builds),
            max_memory_mb: Number(form.memory),
            max_databases: Number(form.databases),
          },
        }),
      ),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: keys.usage });
      notify(`Quota of ${row.name} saved`);
      setEditing(false);
    },
  });
  const submit = (e: SubmitEvent) => {
    e.preventDefault();
    save.mutate();
  };
  return (
    <Tr>
      <Td className="py-3">
        <div className="flex items-center gap-2 font-medium">
          {row.name}
          {row.personal ? <Tag>Personal</Tag> : null}
        </div>
        <div className="mt-0.5 font-mono text-xs text-muted">{row.slug}</div>
        {editing ? (
          <form id={formId} onSubmit={submit} aria-label={`Quota of ${row.name}`}>
            <InlineError error={save.error} />
          </form>
        ) : null}
      </Td>
      {limits.map((l) => {
        const { used, limit } = figures(row, l.key);
        return (
          <Td key={l.key} className="py-3 whitespace-nowrap">
            {editing ? (
              <div className="flex items-center gap-2">
                <div className="w-28">
                  <TextField
                    label={`${l.label} limit of ${row.name}${l.unit}`}
                    hideLabel
                    form={formId}
                    type="number"
                    min={0}
                    max={l.max}
                    inputMode="numeric"
                    value={form[l.key]}
                    onChange={(e) => {
                      setForm((f) => ({ ...f, [l.key]: e.target.value }));
                    }}
                    required
                  />
                </div>
                {l.unit ? (
                  <span aria-hidden="true" className="text-sm text-muted">
                    MB
                  </span>
                ) : null}
              </div>
            ) : (
              <>
                <span>
                  {l.show(used)}
                  <span className="text-muted"> of {l.show(limit)}</span>
                </span>
                <Meter value={used} max={limit} label={`${l.label} of ${row.name}`} />
              </>
            )}
          </Td>
        );
      })}
      <Td className="whitespace-nowrap text-secondary">{row.quota.default ? "Defaults" : "Custom"}</Td>
      <Td className="text-right whitespace-nowrap">
        {editing ? (
          <div className="flex justify-end gap-2">
            <Button
              size="sm"
              onClick={() => {
                setForm(initial());
                save.reset();
                setEditing(false);
              }}
            >
              Cancel
            </Button>
            <Button type="submit" form={formId} size="sm" variant="primary" loading={save.isPending}>
              Save
            </Button>
          </div>
        ) : (
          <RowActions
            name={row.name}
            actions={[
              {
                label: "Edit",
                accessibleLabel: `Edit the quota of ${row.name}`,
                onSelect: () => {
                  setForm(initial());
                  setEditing(true);
                },
              },
            ]}
          />
        )}
      </Td>
    </Tr>
  );
}

/** Every workspace's usage against its quota, editable in place. */
export function Quotas() {
  const usage = usePaged<Row>(keys.usage, (cursor) =>
    unwrap(client.GET("/api/v1/admin/workspaces", { params: { query: { limit: 100, cursor } } })),
  );
  return (
    <>
      <PageHeader
        title="Quotas"
        meta={<QuotaHelp />}
        description="What each workspace uses and may use at most"
      />
      {usage.isPending ? (
        <SkeletonTable label="Loading workspaces" columns={6} rows={3} />
      ) : usage.isError ? (
        <ErrorState error={usage.error} onRetry={() => void usage.refetch()} />
      ) : (
        <Panel flush>
          <Table flush label="Workspace quotas">
            <thead>
              <tr>
                <Th>Workspace</Th>
                {limits.map((l) => (
                  <Th key={l.key}>{l.label}</Th>
                ))}
                <Th>Quota</Th>
                <Th>
                  <span className="sr-only">Actions</span>
                </Th>
              </tr>
            </thead>
            <tbody>
              {usage.items.map((row) => (
                <QuotaRow key={row.slug} row={row} />
              ))}
            </tbody>
          </Table>
          <div className="px-5 pb-4 empty:hidden">
            <LoadMore query={usage} />
          </div>
        </Panel>
      )}
    </>
  );
}
