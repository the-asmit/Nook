import {
  Presence,
  Button,
  ConfirmDialog,
  InlineError,
  Panel,
  RoleNotice,
  TextField,
  useToast,
} from "@nook/ui";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { type SubmitEvent, useState } from "react";
import { useNavigate } from "react-router";

import { SleepHelp } from "../../components/help";
import { client, unwrap } from "../../api/client";
import { keys } from "../../lib/queries";
import { can } from "../../lib/roles";
import { useAppContext } from "./AppLayout";
import { RunAsRootPanel } from "./RunAsRoot";

/** Resources, health check and sleep; deleting the app. */
export function AppSettings() {
  const { ws, slug, app, role } = useAppContext();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const notify = useToast();
  const deletion = can(role, "deleteApp");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [form, setForm] = useState({
    memory: String(app.memory_mb),
    cpu: String(app.cpu_millicores),
    port: String(app.port),
    health: app.health_check_path,
    startup: String(app.startup_timeout_seconds ?? 60),
    sleep: app.sleep_after ?? "15m",
  });
  const set = (field: keyof typeof form) => (e: { target: { value: string } }) => {
    setForm((f) => ({ ...f, [field]: e.target.value }));
  };

  const save = useMutation({
    mutationFn: () =>
      unwrap(
        client.PATCH("/api/v1/workspaces/{slug}/apps/{app}", {
          params: { path: { slug: ws, app: slug } },
          body: {
            memory_mb: Number(form.memory),
            cpu_millicores: Number(form.cpu),
            port: Number(form.port),
            health_check_path: form.health,
            startup_timeout_seconds: Number(form.startup),
            sleep_after: form.sleep.trim(),
          },
        }),
      ),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: keys.app(ws, slug) });
      await queryClient.invalidateQueries({ queryKey: keys.apps(ws) });
      notify("Saved. The settings apply from the next deployment");
    },
  });
  const remove = async () => {
    await unwrap(
      client.DELETE("/api/v1/workspaces/{slug}/apps/{app}", { params: { path: { slug: ws, app: slug } } }),
    );
    await queryClient.invalidateQueries({ queryKey: keys.apps(ws) });
    notify(`Deleted ${slug}`);
    await navigate(`/w/${ws}`, { replace: true });
  };

  const submit = (e: SubmitEvent) => {
    e.preventDefault();
    save.mutate();
  };
  return (
    <div className="space-y-6">
      <Panel
        title="Runtime"
        help={<SleepHelp />}
        description="Memory and CPU are reserved on the node for each instance"
      >
        <form onSubmit={submit} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <TextField
              label="Memory (MB)"
              type="number"
              min={64}
              inputMode="numeric"
              value={form.memory}
              onChange={set("memory")}
              required
            />
            <TextField
              label="CPU (millicores)"
              type="number"
              min={50}
              inputMode="numeric"
              hint="1000 is one CPU"
              value={form.cpu}
              onChange={set("cpu")}
              required
            />
            <TextField
              label="Port"
              type="number"
              min={1}
              max={65535}
              inputMode="numeric"
              value={form.port}
              onChange={set("port")}
              required
            />
            <TextField
              label="Health check path"
              hint="Must answer 2xx before the app takes traffic"
              value={form.health}
              onChange={set("health")}
              className="font-mono"
              required
            />
            <TextField
              label="Startup timeout (seconds)"
              type="number"
              min={1}
              inputMode="numeric"
              value={form.startup}
              onChange={set("startup")}
              required
            />
            <TextField
              label="Sleep after"
              hint='Idle time before it sleeps, such as "15m" or "2h", or "never"'
              value={form.sleep}
              onChange={set("sleep")}
              className="font-mono"
              required
            />
          </div>
          <InlineError error={save.error} />
          <div className="flex justify-end">
            <Button type="submit" variant="primary" loading={save.isPending}>
              Save settings
            </Button>
          </div>
        </form>
      </Panel>

      <RunAsRootPanel ws={ws} app={app} />

      <Panel
        tone="danger"
        title="Delete app"
        description="Stops the app and removes its deployments, images, logs, variables and access grants. This cannot be undone."
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          {deletion.allowed ? <span /> : <RoleNotice>{deletion.reason}</RoleNotice>}
          <Button
            variant="danger"
            disabled={!deletion.allowed}
            onClick={() => {
              setConfirmDelete(true);
            }}
          >
            Delete app
          </Button>
        </div>
      </Panel>

      <Presence>
        {confirmDelete ? (
          <ConfirmDialog
            title={`Delete ${slug}?`}
            confirmLabel="Delete app"
            confirmText={slug}
            onConfirm={remove}
            onClose={() => {
              setConfirmDelete(false);
            }}
          >
            Its URL stops working at once. Deployments, images, logs and variables are removed.
          </ConfirmDialog>
        ) : null}
      </Presence>
    </div>
  );
}
