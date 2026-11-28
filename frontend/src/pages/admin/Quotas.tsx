import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type SubmitEvent, useState } from "react";

import { client, type Schemas, unwrap } from "../../api/client";
import { Tag } from "../../components/Badge";
import { Button } from "../../components/Button";
import { TextField } from "../../components/Field";
import { Section } from "../../components/Layout";
import { ErrorState, InlineError, Loading } from "../../components/States";
import { useToast } from "../../components/Toast";
import { keys } from "../../lib/queries";

function QuotaForm({ ws, quota }: { ws: string; quota: Schemas["Quota"] }) {
  const queryClient = useQueryClient();
  const notify = useToast();
  const [form, setForm] = useState({
    apps: String(quota.max_apps),
    builds: String(quota.max_concurrent_builds),
    memory: String(quota.max_memory_mb),
    databases: String(quota.max_databases ?? 5),
  });
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => {
    setForm((f) => ({ ...f, [k]: e.target.value }));
  };
  const save = useMutation({
    mutationFn: () =>
      unwrap(
        client.PUT("/api/v1/admin/workspaces/{slug}/quota", {
          params: { path: { slug: ws } },
          body: {
            max_apps: Number(form.apps),
            max_concurrent_builds: Number(form.builds),
            max_memory_mb: Number(form.memory),
            max_databases: Number(form.databases),
          },
        }),
      ),
    onSuccess: (data) => {
      queryClient.setQueryData(keys.quota(ws), data);
      notify(`Quota of ${ws} saved.`);
    },
  });
  const submit = (e: SubmitEvent) => {
    e.preventDefault();
    save.mutate();
  };
  return (
    <form onSubmit={submit} className="space-y-4">
      <p className="text-xs text-muted">
        {quota.default ? <Tag>defaults</Tag> : <Tag tone="info">custom</Tag>} Lowering a quota never stops
        what already runs.
      </p>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <TextField
          label="Apps"
          type="number"
          min={0}
          inputMode="numeric"
          value={form.apps}
          onChange={set("apps")}
          required
        />
        <TextField
          label="Concurrent builds"
          type="number"
          min={0}
          inputMode="numeric"
          value={form.builds}
          onChange={set("builds")}
          required
        />
        <TextField
          label="Memory (MB)"
          type="number"
          min={0}
          inputMode="numeric"
          value={form.memory}
          onChange={set("memory")}
          required
        />
        <TextField
          label="Databases"
          type="number"
          min={0}
          inputMode="numeric"
          value={form.databases}
          onChange={set("databases")}
          required
        />
      </div>
      <InlineError error={save.error} />
      <div className="flex justify-end">
        <Button type="submit" variant="primary" loading={save.isPending}>
          Save quota
        </Button>
      </div>
    </form>
  );
}

/** A workspace's quota, looked up by slug. */
export function Quotas() {
  const [input, setInput] = useState("");
  const [ws, setWs] = useState("");
  const quota = useQuery({
    queryKey: keys.quota(ws),
    queryFn: () =>
      unwrap(client.GET("/api/v1/admin/workspaces/{slug}/quota", { params: { path: { slug: ws } } })),
    enabled: ws !== "",
  });
  return (
    <div className="space-y-6">
      <Section
        title="Workspace quota"
        description="Limits on apps, builds, memory and databases for one workspace."
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setWs(input.trim());
          }}
          className="flex flex-wrap items-end gap-3"
        >
          <div className="min-w-64 flex-1">
            <TextField
              label="Workspace slug"
              value={input}
              onChange={(e) => {
                setInput(e.target.value);
              }}
              className="font-mono"
              autoComplete="off"
              required
            />
          </div>
          <Button type="submit" disabled={input.trim() === ""}>
            Show quota
          </Button>
        </form>
      </Section>
      {ws === "" ? null : quota.isPending ? (
        <Loading label="Loading the quota" />
      ) : quota.isError ? (
        <ErrorState error={quota.error} />
      ) : (
        <Section title={<code>{ws}</code>}>
          <QuotaForm key={ws} ws={ws} quota={quota.data} />
        </Section>
      )}
    </div>
  );
}
