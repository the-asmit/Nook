import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router";

import { client, unwrap } from "../../api/client";
import { StatusBadge } from "../../components/Badge";
import { Button } from "../../components/Button";
import { ConfirmDialog } from "../../components/Dialog";
import { Details, Section } from "../../components/Layout";
import { InlineError } from "../../components/States";
import { useToast } from "../../components/Toast";
import { absoluteTime, bytes, cpu, relativeTime } from "../../lib/format";
import { keys } from "../../lib/queries";
import { instanceStatus } from "../../lib/status";
import { useAppContext } from "./AppLayout";

function When({ at }: { at: string | null | undefined }) {
  if (!at) return <span className="text-muted">Never</span>;
  return (
    <time dateTime={at} title={absoluteTime(at)}>
      {relativeTime(at)}
    </time>
  );
}

/** Status, the live instance, sleep and resources; start, stop and wake. */
export function Overview() {
  const { ws, slug, app } = useAppContext();
  const queryClient = useQueryClient();
  const notify = useToast();
  const [confirmStop, setConfirmStop] = useState(false);
  const path = { params: { path: { slug: ws, app: slug } } };

  const refresh = async (data: unknown) => {
    queryClient.setQueryData(keys.app(ws, slug), data);
    await queryClient.invalidateQueries({ queryKey: keys.apps(ws) });
  };
  const start = useMutation({
    mutationFn: () => unwrap(client.POST("/api/v1/workspaces/{slug}/apps/{app}/start", path)),
    onSuccess: async (data) => {
      await refresh(data);
      notify("The app is starting.");
    },
  });
  const wake = useMutation({
    mutationFn: () => unwrap(client.POST("/api/v1/workspaces/{slug}/apps/{app}/wake", path)),
    onSuccess: async (data) => {
      await refresh(data);
      notify("The app is waking up.");
    },
  });
  const stop = async () => {
    const data = await unwrap(client.POST("/api/v1/workspaces/{slug}/apps/{app}/stop", path));
    await refresh(data);
    notify("The app was stopped.");
  };

  const stopped = app.desired_state === "stopped";
  const inst = app.instance;
  return (
    <div className="space-y-6">
      <Section
        title="Status"
        actions={
          <>
            {app.health === "sleeping" ? (
              <Button
                variant="primary"
                loading={wake.isPending}
                onClick={() => {
                  wake.mutate();
                }}
              >
                Wake
              </Button>
            ) : null}
            {stopped ? (
              <Button
                variant="primary"
                loading={start.isPending}
                onClick={() => {
                  start.mutate();
                }}
              >
                Start
              </Button>
            ) : (
              <Button
                onClick={() => {
                  setConfirmStop(true);
                }}
                disabled={app.health === "not_deployed"}
              >
                Stop
              </Button>
            )}
          </>
        }
      >
        <InlineError error={start.error ?? wake.error} />
        <Details
          items={[
            ["Desired state", stopped ? "Stopped" : "Running"],
            [
              "Live deployment",
              app.live_deployment !== null ? (
                <Link to={`deployments/${app.live_deployment}`} className="text-accent hover:underline">
                  #{app.live_deployment}
                </Link>
              ) : null,
            ],
            ["Instance", inst ? <StatusBadge status={instanceStatus(inst.state)} /> : null],
            ["Node", inst ? <code className="text-xs">{inst.node}</code> : null],
            [
              "Published at",
              inst?.host_port ? <code className="text-xs">{`${inst.address}:${inst.host_port}`}</code> : null,
            ],
            ["Restarts", inst ? String(inst.restart_count) : null],
            ["Started", inst ? <When at={inst.started_at} /> : null],
            ["Last healthy", inst ? <When at={inst.last_healthy_at} /> : null],
            ["Last request", <When key="last-request" at={app.last_request_at} />],
          ]}
        />
        {inst?.last_error ? (
          <div className="mt-4 rounded-md border border-danger/30 bg-danger-soft px-3 py-2">
            <p className="text-xs font-medium text-danger">Last error</p>
            <p className="mt-0.5 font-mono text-xs break-words">{inst.last_error}</p>
          </div>
        ) : null}
        {inst?.startup_log ? (
          <div className="mt-4">
            <p className="mb-1 text-xs font-medium text-muted">Output of the failed start</p>
            <pre className="max-h-64 overflow-auto rounded-md bg-code-bg p-3 text-xs text-code-fg">
              {inst.startup_log}
            </pre>
          </div>
        ) : null}
      </Section>

      <div className="grid gap-6 lg:grid-cols-2">
        <Section title="Sleep" description="Idle apps stop and wake on their next request.">
          <Details
            items={[
              [
                "Sleeps after",
                app.sleep_after === "never" ? "Never" : `${app.sleep_after ?? "15m"} without requests`,
              ],
              [
                "Sleeping since",
                app.sleeping_since ? (
                  <span>
                    <When at={app.sleeping_since} />
                    {app.sleep_reason === "evicted" ? " (evicted to make room)" : ""}
                  </span>
                ) : null,
              ],
            ]}
          />
        </Section>
        <Section title="Resources" description="Reserved on the node for each instance.">
          <Details
            items={[
              ["Memory", bytes(app.memory_mb * 1024 * 1024)],
              ["CPU", cpu(app.cpu_millicores)],
              ["Port", String(app.port)],
              [
                "Health check",
                <code key="hc" className="text-xs">
                  {app.health_check_path}
                </code>,
              ],
            ]}
          />
        </Section>
      </div>

      {confirmStop ? (
        <ConfirmDialog
          title={`Stop ${app.slug}?`}
          confirmLabel="Stop app"
          onConfirm={stop}
          onClose={() => {
            setConfirmStop(false);
          }}
        >
          Visitors get an error page until the app is started again. Its deployments and settings stay.
        </ConfirmDialog>
      ) : null}
    </div>
  );
}
