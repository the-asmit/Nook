import {
  bytes,
  cpu,
  Details,
  humanDuration,
  Panel,
  RelativeTime,
  StatusLabel,
  StatusLamp,
  TriangleAlert,
  Icon,
  lampColors,
  relativeTime,
  Tooltip,
} from "@nook/ui";
import type { ReactNode } from "react";
import { Link } from "react-router";

import { SleepHelp } from "../../components/help";
import type { Schemas } from "../../api/client";
import { deploymentOutcome, deploymentStatus, instanceStatus } from "../../lib/status";
import { useAppContext } from "./AppLayout";
import { kindLabel } from "./Deployments";

/**
 * The last deployments as a row of lamps, oldest to newest, each a link: a
 * glance shows whether this app deploys cleanly.
 */
function History({ deployments, live }: { deployments: Schemas["Deployment"][]; live: number | null }) {
  const recent = deployments.slice(0, 30).reverse();
  const current = deployments.find((d) => d.number === live);
  return (
    <Panel
      title="Deployments"
      description={`The last ${recent.length === 1 ? "deployment" : `${recent.length} deployments`}, oldest to newest, colored by how each turned out`}
      actions={
        <Link to="deployments" className="text-sm text-link hover:underline">
          All deployments
        </Link>
      }
    >
      {recent.length === 0 ? (
        <p className="text-base text-secondary">
          Nothing deployed yet. Run <code className="font-mono text-sm">nook deploy</code> in the app&apos;s
          folder.
        </p>
      ) : (
        <>
          <ol className="flex flex-wrap items-center gap-1.5" aria-label="Recent deployments">
            {recent.map((d) => {
              const status = deploymentStatus(d.status);
              const tip = `#${d.number} ${status.label}, ${relativeTime(d.created_at)}`;
              const tipId = `deployment-tip-${d.number}`;
              return (
                <li key={d.number}>
                  <Tooltip id={tipId} text={tip}>
                    <Link
                      to={`deployments/${d.number}`}
                      aria-label={`Deployment ${d.number}: ${status.label}`}
                      aria-describedby={tipId}
                      className={`block size-5 rounded-[3px] ring-offset-2 ring-offset-surface transition-[box-shadow] duration-150 hover:ring-2 hover:ring-line-strong ${lampColors[deploymentOutcome(d)]} ${
                        d.number === live ? "ring-2 ring-fg hover:ring-fg" : ""
                      }`}
                    />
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
            <span>The outlined one is live now</span>
          </p>
          {current ? (
            <p className="mt-4 text-base text-secondary">
              <Link to={`deployments/${current.number}`} className="font-mono text-fg hover:underline">
                #{current.number}
              </Link>{" "}
              is live{current.kind === "build" ? "" : ` (${kindLabel(current).toLowerCase()})`}, released{" "}
              <RelativeTime at={current.live_at ?? current.created_at} />
              {current.created_by ? ` by ${current.created_by}` : ""}.
            </p>
          ) : null}
        </>
      )}
    </Panel>
  );
}

/** Instance details that only describe a running container. */
const liveOnly = new Set(["Internal address", "Started", "Last healthy"]);

/** What runs, where, how it is doing, and how the app is configured. */
export function Overview() {
  const { app, deployments } = useAppContext();
  const inst = app.instance;
  // A sleeping or stopped container has no address or times worth showing.
  const parked = inst?.state === "sleeping" || inst?.state === "stopped";
  const sleepAfter = app.sleep_after ?? "15m";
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

      <History deployments={deployments} live={app.live_deployment} />

      <div className="grid gap-6 lg:grid-cols-5">
        <div className="lg:col-span-3">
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
        </div>
        <div className="lg:col-span-2">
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
                  ) : null,
                ],
              ]}
            />
          </Panel>
        </div>
      </div>

      <Panel
        title="Configuration"
        description="Reserved on the node for each instance; change it in Settings"
      >
        <Details
          columns={4}
          items={[
            ["Memory", bytes(app.memory_mb * 1024 * 1024)],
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
