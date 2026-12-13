import {
  appendLines,
  bytes,
  cpu,
  CopyValue,
  Details,
  duration,
  ErrorState,
  humanDuration,
  Icon,
  lampColors,
  type LogLine,
  LogView,
  Panel,
  PhaseBar,
  RelativeTime,
  relativeTime,
  StatusLabel,
  Table,
  Td,
  Th,
  Tooltip,
  Tr,
  TriangleAlert,
} from "@nook/ui";
import { type ReactNode, useState } from "react";
import { Link } from "react-router";

import { SleepHelp } from "../../components/help";
import type { Schemas } from "../../api/client";
import { deploymentPhases } from "../../lib/phases";
import { deploymentActive, deploymentOutcome, deploymentStatus, instanceStatus } from "../../lib/status";
import { useAppContext } from "./AppLayout";
import { startedBy } from "../../lib/starter";
import { useEventStream } from "../../lib/useEventStream";
import { finishedAt, kindLabel } from "./Deployments";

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
          {` by ${startedBy(shown)}`}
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
 * The last deployments: a row of dots (oldest to newest, each a link) for
 * the glance, and the newest five as a table, one line each.
 */
function Recent({ deployments, live }: { deployments: Schemas["Deployment"][]; live: number | null }) {
  const strip = deployments.slice(0, 30).reverse();
  if (strip.length === 0) return null;
  return (
    <Panel
      title="Deployments"
      actions={
        <Link to="deployments" className="text-sm text-link hover:underline">
          All deployments
        </Link>
      }
      flush
    >
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-b border-line px-5 py-3">
        <ol className="flex flex-wrap items-center gap-1" aria-label="Recent deployments">
          {strip.map((d) => {
            const status = deploymentStatus(d.status);
            const tipId = `deployment-tip-${d.number}`;
            return (
              <li key={d.number}>
                <Tooltip id={tipId} text={`#${d.number} ${status.label}, ${relativeTime(d.created_at)}`}>
                  <Link
                    to={`deployments/${d.number}`}
                    aria-label={`Deployment ${d.number}: ${status.label}`}
                    aria-describedby={tipId}
                    className="flex size-6 items-center justify-center rounded-full transition-colors duration-150 hover:bg-hover"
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
        <p className="text-xs text-muted">Last {strip.length}, oldest first; the ringed one is live</p>
      </div>
      <Table flush label="Latest deployments">
        <thead>
          <tr>
            <Th>Deployment</Th>
            <Th>Status</Th>
            <Th>By</Th>
            <Th>Started</Th>
            <Th className="text-right">Took</Th>
          </tr>
        </thead>
        <tbody>
          {deployments.slice(0, 5).map((d) => {
            const end = finishedAt(d);
            return (
              <Tr key={d.number}>
                <Td className="whitespace-nowrap">
                  <Link to={`deployments/${d.number}`} className="font-mono text-sm text-fg hover:underline">
                    #{d.number}
                  </Link>
                </Td>
                <Td className="whitespace-nowrap">
                  <StatusLabel status={deploymentStatus(d.status)} />
                </Td>
                <Td className="max-w-48 truncate whitespace-nowrap text-secondary" title={startedBy(d)}>
                  {startedBy(d)}
                </Td>
                <Td className="whitespace-nowrap text-secondary">
                  <RelativeTime at={d.created_at} />
                </Td>
                <Td className="text-right whitespace-nowrap text-secondary tabular-nums">
                  {end ? duration(d.created_at, end) : "In progress"}
                </Td>
              </Tr>
            );
          })}
        </tbody>
      </Table>
    </Panel>
  );
}

let nextLine = 1;

/** The app's newest runtime output (a snapshot; the Logs tab follows it live). */
function LatestLogs({ ws, slug, hasInstance }: { ws: string; slug: string; hasInstance: boolean }) {
  const [lines, setLines] = useState<LogLine[]>([]);
  const url = hasInstance
    ? `/api/v1/workspaces/${encodeURIComponent(ws)}/apps/${encodeURIComponent(slug)}/logs?tail=8`
    : null;
  const stream = useEventStream(url, (event) => {
    if (event.event === "line") {
      const l = JSON.parse(event.data) as { time: string; stream: string; text: string };
      setLines((all) => appendLines(all, [{ id: nextLine++, ...l }]));
    }
  });
  return (
    <Panel
      title="Latest log lines"
      actions={
        <Link to="logs" className="text-sm text-link hover:underline">
          Follow the logs
        </Link>
      }
      flush
    >
      {stream.state === "error" ? (
        <div className="p-4">
          <ErrorState error={stream.error} />
        </div>
      ) : (
        <LogView
          compact
          showTime
          lines={lines}
          label={`Latest log lines of ${slug}`}
          empty={
            !hasInstance
              ? "No instance has run yet, so there is no output."
              : stream.state === "connecting"
                ? "Loading the latest lines"
                : "No recent output. Visit the app to make it log something."
          }
        />
      )}
    </Panel>
  );
}

/** Instance details that only describe a running container. */
const liveOnly = new Set(["Internal address", "Started", "Last healthy"]);

/** What runs, where, how it is doing, and how the app is configured. */
export function Overview() {
  const { ws, slug, app, deployments } = useAppContext();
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

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-6">
          <Release deployments={deployments} live={app.live_deployment} />
          <Recent deployments={deployments} live={app.live_deployment} />
          <LatestLogs ws={ws} slug={slug} hasInstance={inst !== null} />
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
