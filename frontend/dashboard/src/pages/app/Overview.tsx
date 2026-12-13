import {
  bytes,
  cpu,
  CopyValue,
  Details,
  humanDuration,
  Icon,
  lampColors,
  Meter,
  Panel,
  PhaseBar,
  RelativeTime,
  relativeTime,
  StatusLabel,
  StatusLamp,
  Tooltip,
  TriangleAlert,
} from "@nook/ui";
import type { ReactNode } from "react";
import { Link } from "react-router";

import { SleepHelp } from "../../components/help";
import type { Schemas } from "../../api/client";
import { deploymentPhases } from "../../lib/phases";
import { useWorkspaceUsage } from "../../lib/queries";
import { deploymentActive, deploymentOutcome, deploymentStatus, instanceStatus } from "../../lib/status";
import { useAppContext } from "./AppLayout";
import { kindLabel } from "./Deployments";

/**
 * The deployment that serves (or the one on its way) as Nook's deploy
 * timeline: how long it queued, built and released, ending in the live
 * line once it serves.
 */
function Release({ deployments, live }: { deployments: Schemas["Deployment"][]; live: number | null }) {
  const current = deployments.find((d) => d.number === live);
  const coming = deployments.find((d) => d.number > (live ?? 0) && deploymentActive(d.status));
  const shown = coming ?? current;
  if (!shown)
    return (
      <Panel title="Live deployment">
        <p className="text-base text-secondary">
          Nothing serves yet. Run <code className="font-mono text-sm">nook deploy</code> in the app&apos;s
          folder.
        </p>
      </Panel>
    );
  const isLive = shown.number === live;
  const status = deploymentStatus(shown.status);
  return (
    <Panel
      title={isLive ? "Live deployment" : "Deployment on its way"}
      actions={<span className="text-xs text-muted">{kindLabel(shown)}</span>}
    >
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <Link
          to={`deployments/${shown.number}`}
          className="font-mono text-2xl font-semibold tracking-title text-fg hover:underline"
        >
          #{shown.number}
        </Link>
        <StatusLabel status={status} />
        <span className="text-sm text-secondary">
          {isLive ? "released " : "started "}
          <RelativeTime at={isLive ? (shown.live_at ?? shown.created_at) : shown.created_at} />
          {shown.created_by ? ` by ${shown.created_by}` : ""}
        </span>
      </div>
      <div className="mt-5">
        <PhaseBar
          phases={deploymentPhases(shown)}
          live={isLive}
          label={`Deployment ${shown.number}: ${status.label.toLowerCase()}`}
        />
      </div>
      {shown.image_digest ? (
        <div className="mt-5 flex min-w-0 items-center gap-3 border-t border-line pt-4">
          <span className="shrink-0 text-xs text-muted">Image</span>
          <CopyValue value={shown.image_digest} label="Copy the image digest" />
        </div>
      ) : null}
    </Panel>
  );
}

/**
 * The last deployments as a row of dots, oldest to newest, each a link: a
 * glance shows whether this app deploys cleanly.
 */
function History({ deployments, live }: { deployments: Schemas["Deployment"][]; live: number | null }) {
  const recent = deployments.slice(0, 30).reverse();
  if (recent.length === 0) return null;
  return (
    <Panel
      title="Deployments"
      description={`The last ${recent.length === 1 ? "deployment" : `${recent.length} deployments`}, oldest to newest`}
      actions={
        <Link to="deployments" className="text-sm text-link hover:underline">
          All deployments
        </Link>
      }
    >
      <ol className="flex flex-wrap items-center gap-1" aria-label="Recent deployments">
        {recent.map((d) => {
          const status = deploymentStatus(d.status);
          const tipId = `deployment-tip-${d.number}`;
          return (
            <li key={d.number}>
              <Tooltip id={tipId} text={`#${d.number} ${status.label}, ${relativeTime(d.created_at)}`}>
                <Link
                  to={`deployments/${d.number}`}
                  aria-label={`Deployment ${d.number}: ${status.label}`}
                  aria-describedby={tipId}
                  className="group flex size-6 items-center justify-center rounded-full transition-colors duration-150 hover:bg-hover"
                >
                  <span
                    aria-hidden="true"
                    className={`relative block rounded-full ${lampColors[deploymentOutcome(d)]} ${
                      d.number === live ? "size-2.5 ring-4 ring-accent-soft" : "size-2"
                    }`}
                  />
                </Link>
              </Tooltip>
            </li>
          );
        })}
      </ol>
      <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
        <span className="inline-flex items-center gap-1.5">
          <StatusLamp tone="ok" /> went live
        </span>
        <span className="inline-flex items-center gap-1.5">
          <StatusLamp tone="fail" /> failed
        </span>
        <span className="inline-flex items-center gap-1.5">
          <StatusLamp tone="busy" /> in progress
        </span>
        <span className="inline-flex items-center gap-1.5">
          <StatusLamp tone="off" /> canceled
        </span>
        <span>The ringed one is live now</span>
      </p>
    </Panel>
  );
}

/** Instance details that only describe a running container. */
const liveOnly = new Set(["Internal address", "Started", "Last healthy"]);

/** What runs, where, how it is doing, and how the app is configured. */
export function Overview() {
  const { ws, app, deployments } = useAppContext();
  const usage = useWorkspaceUsage(ws);
  const inst = app.instance;
  // A sleeping or stopped container has no address or times worth showing.
  const parked = inst?.state === "sleeping" || inst?.state === "stopped";
  const sleepAfter = app.sleep_after ?? "15m";
  const quota = usage.data?.quota.max_memory_mb;
  return (
    <div className="space-y-6">
      {inst?.last_error ? (
        <div role="alert" className="flex gap-3 rounded-lg border border-bad/30 bg-bad-surface px-4 py-4">
          <Icon icon={TriangleAlert} className="mt-1 text-bad" />
          <div className="min-w-0">
            <p className="text-base text-fg">The instance reported an error</p>
            <p className="mt-1 font-mono text-sm break-words text-secondary">{inst.last_error}</p>
          </div>
        </div>
      ) : null}

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-6">
          <Release deployments={deployments} live={app.live_deployment} />
          <History deployments={deployments} live={app.live_deployment} />
        </div>
        <div className="min-w-0 space-y-6">
          <Panel
            title="Instance"
            description={
              parked
                ? "The container is stopped; the next visit starts it again"
                : "The container serving the live deployment"
            }
          >
            {inst ? (
              <Details
                columns={2}
                items={(
                  [
                    ["State", <StatusLabel key="s" status={instanceStatus(inst.state)} />],
                    [
                      "Node",
                      <span key="n" className="font-mono text-sm">
                        {inst.node}
                      </span>,
                    ],
                    [
                      "Internal address",
                      inst.host_port ? (
                        <span
                          key="p"
                          className="font-mono text-sm"
                        >{`${inst.address}:${inst.host_port}`}</span>
                      ) : null,
                    ],
                    [
                      "Restarts",
                      <span key="r" className="tabular-nums">
                        {inst.restart_count}
                      </span>,
                    ],
                    ["Started", <RelativeTime key="st" at={inst.started_at} />],
                    ["Last healthy", <RelativeTime key="h" at={inst.last_healthy_at} />],
                  ] as [string, ReactNode][]
                ).filter(([label]) => !parked || !liveOnly.has(label))}
              />
            ) : (
              <p className="text-base text-secondary">
                No instance runs. Deploy the app, or start it if it is stopped.
              </p>
            )}
          </Panel>
          <Panel
            title="Traffic and sleep"
            help={<SleepHelp />}
            description="Idle apps stop and wake on the next visit"
          >
            <Details
              columns={2}
              items={[
                ["Last visit", <RelativeTime key="v" at={app.last_request_at} />],
                [
                  "Sleeps after",
                  sleepAfter === "never" ? "Never sleeps" : `${humanDuration(sleepAfter)} idle`,
                ],
                [
                  "Sleeping since",
                  app.sleeping_since ? (
                    <span key="ss">
                      <RelativeTime at={app.sleeping_since} />
                      {app.sleep_reason === "evicted" ? ", to make room" : ""}
                    </span>
                  ) : (
                    <span key="ss" className="text-muted">
                      Awake
                    </span>
                  ),
                ],
              ]}
            />
          </Panel>
          <Panel
            title="Configuration"
            description="Reserved on the node for each instance; change it in Settings"
          >
            <Details
              columns={2}
              items={[
                [
                  "Memory",
                  <span key="m">
                    {bytes(app.memory_mb * 1024 * 1024)}
                    {quota ? (
                      <Meter
                        value={app.memory_mb}
                        max={quota}
                        label="Share of the workspace's memory quota"
                      />
                    ) : null}
                  </span>,
                ],
                ["CPU", cpu(app.cpu_millicores)],
                [
                  "Port",
                  <span key="port" className="font-mono text-sm">
                    {app.port}
                  </span>,
                ],
                [
                  "Health check",
                  <span key="hc" className="font-mono text-sm">
                    {app.health_check_path}
                  </span>,
                ],
              ]}
            />
          </Panel>
        </div>
      </div>

      {inst?.startup_log ? (
        <Panel title="Output of the failed start">
          <pre className="max-h-72 overflow-auto rounded-md bg-log-bg p-4 font-mono text-xs text-log-fg">
            {inst.startup_log}
          </pre>
        </Panel>
      ) : null}
    </div>
  );
}
