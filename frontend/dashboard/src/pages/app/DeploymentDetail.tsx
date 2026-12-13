import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Table,
  appendLines,
  ChevronRight,
  CopyValue,
  Details,
  duration,
  ErrorState,
  Icon,
  type LogLine,
  LogView,
  Panel,
  PhaseBar,
  RelativeTime,
  SkeletonPanel,
  StatusLabel,
  StatusLamp,
  Td,
  Th,
  Tr,
} from "@nook/ui";
import { useState } from "react";
import { Link, useParams } from "react-router";

import { ApiError, client, type Schemas, unwrap } from "../../api/client";
import { deploymentChanging, keys, poll } from "../../lib/queries";
import { deploymentPhases } from "../../lib/phases";
import { startedBy } from "../../lib/starter";
import { deploymentStatus } from "../../lib/status";
import { useEventStream } from "../../lib/useEventStream";
import { NotFound } from "../NotFound";
import { useAppContext } from "./AppLayout";
import { finishedAt, kindLabel } from "./Deployments";

/**
 * Where the deployment is on its way to live, as Nook's deploy timeline
 * (the same bar as on the app's overview).
 */
function Progress({ deployment }: { deployment: Schemas["Deployment"] }) {
  const status = deploymentStatus(deployment.status);
  return (
    <PhaseBar
      phases={deploymentPhases(deployment)}
      live={deployment.status === "live"}
      label={`Rollout progress: ${status.label.toLowerCase()}`}
    />
  );
}

let nextLine = 1;

/** Follows the build log and rollout status of a deployment in progress. */
function LiveLog({ ws, slug, number }: { ws: string; slug: string; number: number }) {
  const queryClient = useQueryClient();
  const [lines, setLines] = useState<LogLine[]>([]);
  const url = `/api/v1/workspaces/${encodeURIComponent(ws)}/apps/${encodeURIComponent(slug)}/deployments/${number}/build-log?follow=1`;
  const stream = useEventStream(url, (event) => {
    if (event.event === "line") {
      const { text } = JSON.parse(event.data) as { text: string };
      setLines((l) => appendLines(l, [{ id: nextLine++, text }]));
    } else if (event.event === "status") {
      void queryClient.invalidateQueries({ queryKey: keys.deployment(ws, slug, number) });
    } else if (event.event === "end") {
      const detail = JSON.parse(event.data) as Partial<Schemas["Deployment"]>;
      if (detail.number !== undefined) queryClient.setQueryData(keys.deployment(ws, slug, number), detail);
      void queryClient.invalidateQueries({ queryKey: keys.app(ws, slug) });
      void queryClient.invalidateQueries({ queryKey: keys.deployments(ws, slug) });
    }
  });
  return (
    <div className="space-y-3">
      <p className="flex items-center gap-2 text-sm text-secondary" role="status">
        <StatusLamp tone={stream.state === "open" ? "busy" : stream.state === "ended" ? "ok" : "none"} />
        {stream.state === "connecting"
          ? "Connecting to the build log"
          : stream.state === "open"
            ? "Streaming the build log live"
            : stream.state === "ended"
              ? "The deployment finished"
              : ""}
      </p>
      {stream.state === "error" ? <ErrorState error={stream.error} /> : null}
      <LogView lines={lines} label={`Build log of deployment #${number}`} empty="Waiting for output" />
    </div>
  );
}

/** The stored log of a finished deployment. */
function StoredLog({ ws, slug, number }: { ws: string; slug: string; number: number }) {
  const log = useQuery({
    queryKey: [...keys.deployment(ws, slug, number), "log"],
    queryFn: () =>
      unwrap(
        client.GET("/api/v1/workspaces/{slug}/apps/{app}/deployments/{number}/build-log", {
          params: { path: { slug: ws, app: slug, number } },
          parseAs: "text",
        }),
      ),
    staleTime: Infinity,
  });
  if (log.isPending) return <SkeletonPanel label="Loading the build log" lines={1} />;
  if (log.isError) return <ErrorState error={log.error} onRetry={() => void log.refetch()} />;
  const lines = log.data.split("\n").map((text, i) => ({ id: i, text }));
  if (lines.at(-1)?.text === "") lines.pop();
  return (
    <LogView
      lines={lines}
      label={`Build log of deployment #${number}`}
      empty="This deployment has no build log: it released an existing image."
    />
  );
}

/** One deployment: status, rollout progress, build attempts and its log. */
export function DeploymentDetail() {
  const { ws, slug, app } = useAppContext();
  const { number: raw } = useParams();
  const number = Number(raw);
  const deployment = useQuery({
    queryKey: keys.deployment(ws, slug, number),
    queryFn: () =>
      unwrap(
        client.GET("/api/v1/workspaces/{slug}/apps/{app}/deployments/{number}", {
          params: { path: { slug: ws, app: slug, number } },
        }),
      ),
    refetchInterval: (q) => (q.state.data && deploymentChanging(q.state.data, app) ? poll.changing : false),
    enabled: Number.isInteger(number) && number > 0,
  });
  if (!Number.isInteger(number) || number < 1) return <NotFound message="Deployment not found" />;
  if (deployment.isPending) return <SkeletonPanel label="Loading the deployment" />;
  if (deployment.isError) {
    if (deployment.error instanceof ApiError && deployment.error.status === 404) {
      return <NotFound message="Deployment not found" />;
    }
    return <ErrorState error={deployment.error} onRetry={() => void deployment.refetch()} />;
  }
  const d = deployment.data;
  const end = finishedAt(d);
  const active = deploymentChanging(d, app);
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-2">
          <Link to=".." relative="path" className="text-sm text-secondary transition-colors hover:text-fg">
            Deployments
          </Link>
          <Icon icon={ChevronRight} className="text-muted" />
          <h2 className="font-mono text-lg font-semibold tracking-heading text-fg">#{d.number}</h2>
          <span className="ml-2">
            <StatusLabel status={deploymentStatus(d.status)} />
          </span>
        </div>
      </div>
      <div className="rounded-lg border border-line bg-surface px-5 py-4 shadow-card">
        <Progress deployment={d} />
      </div>

      {d.failure_reason ? (
        <div
          role="alert"
          className="rounded-lg border border-bad/30 bg-bad-surface px-4 py-3 text-base text-fg"
        >
          {d.failure_reason}
        </div>
      ) : null}

      <Panel>
        <Details
          items={[
            ["Kind", kindLabel(d)],
            ["Started by", startedBy(d)],
            ["Started", <RelativeTime key="s" at={d.created_at} />],
            ["Duration", end ? duration(d.created_at, end) : active ? "In progress" : null],
            [
              "Image",
              d.image_digest ? (
                <CopyValue key="i" value={d.image ?? d.image_digest} display={d.image_digest.slice(0, 19)} />
              ) : null,
            ],
            ["Instance", d.instance ? `${d.instance.state} on ${d.instance.node}` : null],
          ]}
        />
      </Panel>

      {d.builds && d.builds.length > 0 ? (
        <Panel
          title="Build attempts"
          description="Infrastructure failures retry on another node, up to 3 attempts"
          flush
        >
          <Table flush label="Build attempts">
            <thead>
              <tr>
                <Th>Attempt</Th>
                <Th>Node</Th>
                <Th>Result</Th>
                <Th>Duration</Th>
                <Th>Message</Th>
              </tr>
            </thead>
            <tbody>
              {d.builds.map((b) => (
                <Tr key={b.attempt}>
                  <Td>{b.attempt}</Td>
                  <Td>
                    <span className="font-mono text-xs">{b.node}</span>
                  </Td>
                  <Td>{b.result ?? "running"}</Td>
                  <Td className="text-secondary">
                    {duration(b.started_at ?? b.dispatched_at, b.finished_at)}
                  </Td>
                  <Td className="text-secondary">{b.message}</Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        </Panel>
      ) : null}

      <section aria-labelledby="build-log" className="space-y-3">
        <h3 id="build-log" className="text-base font-medium text-fg">
          Build log
        </h3>
        {active ? (
          <LiveLog ws={ws} slug={slug} number={d.number} />
        ) : (
          <StoredLog ws={ws} slug={slug} number={d.number} />
        )}
      </section>
    </div>
  );
}
