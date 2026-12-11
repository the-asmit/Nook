import {
  bytes,
  ErrorState,
  PageHeader,
  Panel,
  RelativeTime,
  Skeleton,
  SkeletonPanel,
  StatusLabel,
  StatusLamp,
  type Tone,
} from "@nook/ui";
import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { Link } from "react-router";

import { client, type Schemas, unwrap } from "../../api/client";
import { keys, poll } from "../../lib/queries";
import { nodeStatus, type Status } from "../../lib/status";

type Overview = Schemas["AdminOverview"];

/** One line for the whole installation: the worst thing that is true. */
export function clusterHealth(o: Overview): Status {
  const n = o.nodes;
  if (n.total === 0) return { label: "No worker nodes yet", tone: "none" };
  if (n.dead > 0) return { label: `${n.dead} of ${n.total} nodes dead; their apps fail over`, tone: "bad" };
  if (o.apps.crashed > 0) {
    return {
      label: `${o.apps.crashed} ${o.apps.crashed === 1 ? "app has" : "apps have"} crashed`,
      tone: "bad",
    };
  }
  if (n.suspect > 0) return { label: `${n.suspect} of ${n.total} nodes missed heartbeats`, tone: "warn" };
  if (n.draining > 0) return { label: `${n.draining} of ${n.total} nodes draining`, tone: "warn" };
  return { label: `All ${n.total} ${n.total === 1 ? "node" : "nodes"} ready`, tone: "ok" };
}

/** A count with its lamp and label, linking where the details are. */
function Count({ tone, label, value }: { tone: Tone; label: string; value: number }) {
  return (
    <li className="flex items-center justify-between gap-3 py-1.5">
      <span className="flex items-center gap-2 text-secondary">
        <StatusLamp tone={value > 0 ? tone : "none"} />
        {label}
      </span>
      <span className="text-fg tabular-nums">{value}</span>
    </li>
  );
}

/** A summary card: the big figure, what it counts, then the breakdown. */
function Card({
  title,
  figure,
  unit,
  children,
}: {
  title: string;
  figure: ReactNode;
  unit: string;
  children: ReactNode;
}) {
  return (
    <Panel>
      <h2 className="text-sm text-secondary">{title}</h2>
      <p className="mt-1 text-2xl font-medium text-fg tabular-nums">
        {figure}
        <span className="ml-2 text-base font-normal text-muted">{unit}</span>
      </p>
      <div className="mt-4 border-t border-line pt-3 text-sm">{children}</div>
    </Panel>
  );
}

const mb = 1024 * 1024;

/** Reserved memory against what the live nodes have. */
function MemoryBar({ memory }: { memory: Overview["memory"] }) {
  const total = memory.total_bytes / mb;
  const reserved = Math.min(memory.reserved_mb, total);
  const pct = total > 0 ? (reserved / total) * 100 : 0;
  return (
    <svg
      role="img"
      aria-label={`${bytes(memory.reserved_mb * mb)} of ${bytes(memory.total_bytes)} reserved`}
      className="block h-2 w-full overflow-hidden rounded-full"
      viewBox="0 0 100 2"
      preserveAspectRatio="none"
    >
      <rect width="100" height="2" className="fill-raised" />
      {pct > 0 ? <rect width={pct} height="2" className="fill-fg" /> : null}
    </svg>
  );
}

/** "0%", "<1%" for a sliver, otherwise the whole percent. */
export function percentReserved(reservedMB: number, totalBytes: number): string {
  const total = totalBytes / mb;
  if (total <= 0 || reservedMB <= 0) return "0%";
  const pct = (Math.min(reservedMB, total) / total) * 100;
  return pct < 1 ? "<1%" : `${Math.round(pct)}%`;
}

/** "hello-go moved to worker-2 after its node died", "worker-1 became dead". */
function describe(e: Overview["events"][number]): { tone: Tone; text: ReactNode } {
  if (e.kind === "node") {
    const to = nodeStatus((e.to ?? "ready") as Schemas["NodeStatus"]);
    return {
      tone: to.tone,
      text: (
        <>
          <span className="font-medium text-fg">{e.node}</span> became {to.label.toLowerCase()}
          {e.reason ? <span className="text-muted">: {e.reason}</span> : null}
        </>
      ),
    };
  }
  const app =
    e.workspace && e.app ? (
      <Link to={`/w/${e.workspace}/apps/${e.app}`} className="font-medium text-fg hover:underline">
        {e.app}
      </Link>
    ) : (
      <span className="font-medium text-fg">{e.app}</span>
    );
  return {
    tone: e.kind === "failover" ? "warn" : "busy",
    text: (
      <>
        {app} moved to <span className="font-medium text-fg">{e.node}</span>
        {e.kind === "failover" ? " after its node failed" : " while its node drained"}
      </>
    ),
  };
}

/** The installation at a glance: health, nodes, apps, memory and recent events. */
export function AdminOverview() {
  const overview = useQuery({
    queryKey: keys.overview,
    queryFn: () => unwrap(client.GET("/api/v1/admin/overview")),
    refetchInterval: poll.steady,
  });
  const header = (meta?: ReactNode) => (
    <PageHeader
      title="Overview"
      meta={meta}
      description="The installation at a glance: worker nodes, what the apps are doing, and memory"
    />
  );
  if (overview.isPending) {
    return (
      <>
        {header(<Skeleton className="h-4 w-40" />)}
        <SkeletonPanel label="Loading the overview" lines={2} />
      </>
    );
  }
  if (overview.isError) {
    return (
      <>
        {header()}
        <ErrorState error={overview.error} onRetry={() => void overview.refetch()} />
      </>
    );
  }
  const o = overview.data;
  return (
    <>
      {header(<StatusLabel status={clusterHealth(o)} />)}
      <div className="grid gap-6 lg:grid-cols-3">
        <Card title="Worker nodes" figure={o.nodes.total} unit={o.nodes.total === 1 ? "node" : "nodes"}>
          <ul>
            <Count tone="ok" label="Ready" value={o.nodes.ready} />
            <Count tone="busy" label="Joining" value={o.nodes.joining} />
            <Count tone="warn" label="Draining" value={o.nodes.draining} />
            <Count tone="warn" label="Suspect" value={o.nodes.suspect} />
            <Count tone="bad" label="Dead" value={o.nodes.dead} />
          </ul>
          <Link to="/admin/nodes" className="mt-2 inline-block text-link hover:underline">
            All nodes
          </Link>
        </Card>
        <Card title="Apps" figure={o.apps.total} unit={o.apps.total === 1 ? "app" : "apps"}>
          <ul>
            <Count tone="ok" label="Running" value={o.apps.running} />
            <Count tone="sleep" label="Sleeping" value={o.apps.sleeping} />
            <Count tone="bad" label="Crashed" value={o.apps.crashed} />
            <Count tone="off" label="Stopped" value={o.apps.stopped} />
          </ul>
          <p className="mt-2 text-secondary">
            App database server:{" "}
            {o.database_server ? (
              <Link to="/admin/database" className="text-link underline underline-offset-2">
                {o.database_server}
              </Link>
            ) : (
              "not running"
            )}
          </p>
        </Card>
        <Card
          title="Memory reserved"
          figure={percentReserved(o.memory.reserved_mb, o.memory.total_bytes)}
          unit={`of ${bytes(o.memory.total_bytes)}`}
        >
          <MemoryBar memory={o.memory} />
          <ul className="mt-3">
            <li className="flex items-center justify-between gap-3 py-1.5">
              <span className="flex items-center gap-2 text-secondary">
                <span aria-hidden="true" className="size-2.5 rounded-[2px] bg-fg" />
                Reserved by running instances
              </span>
              <span className="text-fg tabular-nums">{bytes(o.memory.reserved_mb * mb)}</span>
            </li>
            <li className="flex items-center justify-between gap-3 py-1.5">
              <span className="flex items-center gap-2 text-secondary">
                {/* Not drawn in the bar (it is free memory); aligned with the line above. */}
                <span aria-hidden="true" className="size-2.5" />
                Released by {o.memory.sleeping_apps} sleeping {o.memory.sleeping_apps === 1 ? "app" : "apps"}
              </span>
              <span className="text-fg tabular-nums">{bytes(o.memory.freed_by_sleeping_mb * mb)}</span>
            </li>
          </ul>
        </Card>
      </div>

      <div className="mt-8">
        <Panel
          title="Recent events"
          description="Node state changes and apps moved by failover or draining"
          flush
        >
          {o.events.length === 0 ? (
            <p className="px-5 py-5 text-base text-secondary">
              Nothing has happened yet. Node state changes and app moves appear here.
            </p>
          ) : (
            <ol className="divide-y divide-line">
              {o.events.map((e, i) => {
                const d = describe(e);
                return (
                  <li key={i} className="flex items-start gap-3 px-5 py-3 text-sm">
                    <span className="flex h-5 items-center">
                      <StatusLamp tone={d.tone} />
                    </span>
                    <p className="min-w-0 flex-1 text-secondary">{d.text}</p>
                    <span className="shrink-0 text-muted">
                      <RelativeTime at={e.at} />
                    </span>
                  </li>
                );
              })}
            </ol>
          )}
        </Panel>
      </div>
    </>
  );
}
