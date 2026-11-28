import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useParams } from "react-router";

import { ApiError, client, type Schemas, unwrap } from "../../api/client";
import { StatusBadge } from "../../components/Badge";
import { CopyValue } from "../../components/Copy";
import { Details, Section, Table, Td, Th } from "../../components/Layout";
import { appendLines, type LogLine, LogView } from "../../components/LogView";
import { ErrorState, Loading } from "../../components/States";
import { absoluteTime, duration, relativeTime } from "../../lib/format";
import { deploymentChanging, keys, poll } from "../../lib/queries";
import { deploymentStatus } from "../../lib/status";
import { useEventStream } from "../../lib/useEventStream";
import { NotFound } from "../NotFound";
import { useAppContext } from "./AppLayout";
import { finishedAt, kindLabel } from "./Deployments";

const steps: {
  status: Schemas["DeploymentStatus"];
  label: string;
  at: (d: Schemas["Deployment"]) => string | null | undefined;
}[] = [
  { status: "queued", label: "Queued", at: (d) => d.queued_at },
  { status: "building", label: "Building", at: (d) => d.building_at },
  { status: "built", label: "Built", at: (d) => d.built_at },
  { status: "deploying", label: "Deploying", at: (d) => d.deploying_at },
  { status: "live", label: "Live", at: (d) => d.live_at },
];

/** Where the deployment is on its way to live. */
function Progress({ deployment }: { deployment: Schemas["Deployment"] }) {
  const relevant =
    deployment.kind === "build"
      ? steps
      : steps.filter((s) => s.status === "deploying" || s.status === "live");
  return (
    <ol className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs" aria-label="Rollout progress">
      {relevant.map((s, i) => {
        const at = s.at(deployment);
        // The step in progress is highlighted; reached steps (Live included) are done.
        const current = deployment.status === s.status && deploymentChanging(deployment.status);
        return (
          <li key={s.status} className="flex items-center gap-2">
            {i > 0 ? <span aria-hidden="true" className="h-px w-6 bg-line-strong" /> : null}
            <span
              aria-current={current ? "step" : undefined}
              className={`rounded-full px-2 py-0.5 ${
                current
                  ? "bg-info-soft text-info"
                  : at
                    ? "bg-success-soft text-success"
                    : "bg-subtle text-muted"
              }`}
              title={at ? absoluteTime(at) : undefined}
            >
              {s.label}
            </span>
          </li>
        );
      })}
    </ol>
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
    <div className="space-y-2">
      <p className="text-xs text-muted" role="status">
        {stream.state === "connecting"
          ? "Connecting to the build log…"
          : stream.state === "open"
            ? "Streaming the build log live."
            : stream.state === "ended"
              ? "The deployment finished."
              : ""}
      </p>
      {stream.state === "error" ? <ErrorState error={stream.error} /> : null}
      <LogView lines={lines} label={`Build log of deployment #${number}`} empty="Waiting for output…" />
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
  if (log.isPending) return <Loading label="Loading the build log" />;
  if (log.isError) return <ErrorState error={log.error} onRetry={() => void log.refetch()} />;
  const lines = log.data.split("\n").map((text, i) => ({ id: i, text }));
  if (lines.at(-1)?.text === "") lines.pop();
  return (
    <LogView
      lines={lines}
      label={`Build log of deployment #${number}`}
      empty="This deployment has no build log."
    />
  );
}

/** One deployment: status, rollout progress, build attempts and its log. */
export function DeploymentDetail() {
  const { ws, slug } = useAppContext();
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
    refetchInterval: (q) => (q.state.data && deploymentChanging(q.state.data.status) ? poll.changing : false),
    enabled: Number.isInteger(number) && number > 0,
  });
  if (!Number.isInteger(number) || number < 1) return <NotFound message="Deployment not found." />;
  if (deployment.isPending) return <Loading label="Loading the deployment" />;
  if (deployment.isError) {
    if (deployment.error instanceof ApiError && deployment.error.status === 404) {
      return <NotFound message="Deployment not found." />;
    }
    return <ErrorState error={deployment.error} onRetry={() => void deployment.refetch()} />;
  }
  const d = deployment.data;
  const end = finishedAt(d);
  const active = deploymentChanging(d.status);
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link to=".." relative="path" className="text-muted hover:text-fg">
            Deployments
          </Link>
          <span aria-hidden="true" className="text-line-strong">
            /
          </span>
          <h2 className="text-base font-semibold">#{d.number}</h2>
          <StatusBadge status={deploymentStatus(d.status)} />
        </div>
        <Progress deployment={d} />
      </div>
      <Section>
        <Details
          items={[
            ["Kind", kindLabel(d)],
            ["Started by", d.created_by],
            [
              "Started",
              <time key="s" dateTime={d.created_at} title={absoluteTime(d.created_at)}>
                {relativeTime(d.created_at)}
              </time>,
            ],
            ["Duration", end ? duration(d.created_at, end) : active ? "In progress" : null],
            [
              "Image",
              d.image_digest ? (
                <CopyValue key="i" value={d.image ?? d.image_digest} display={d.image_digest} />
              ) : null,
            ],
            ["Instance", d.instance ? `${d.instance.state} on ${d.instance.node}` : null],
          ]}
        />
        {d.failure_reason ? (
          <div className="mt-4 rounded-md border border-danger/30 bg-danger-soft px-3 py-2 text-sm">
            <span className="font-medium text-danger">Failed: </span>
            {d.failure_reason}
          </div>
        ) : null}
      </Section>
      {d.builds && d.builds.length > 0 ? (
        <Table label="Build attempts">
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
              <tr key={b.attempt}>
                <Td>{b.attempt}</Td>
                <Td>
                  <code className="text-xs">{b.node}</code>
                </Td>
                <Td>{b.result ?? "running"}</Td>
                <Td className="text-muted">{duration(b.started_at ?? b.dispatched_at, b.finished_at)}</Td>
                <Td className="text-muted">{b.message}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
      ) : null}
      <section aria-labelledby="build-log">
        <h3 id="build-log" className="mb-2 font-semibold">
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
