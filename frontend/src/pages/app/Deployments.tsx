import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useNavigate } from "react-router";

import { client, type Schemas, unwrap } from "../../api/client";
import { StatusBadge } from "../../components/Badge";
import { Button } from "../../components/Button";
import { ConfirmDialog } from "../../components/Dialog";
import { Table, Td, Th } from "../../components/Layout";
import { LoadMore } from "../../components/LoadMore";
import { EmptyState, ErrorState, Loading } from "../../components/States";
import { useToast } from "../../components/Toast";
import { absoluteTime, duration, relativeTime, short } from "../../lib/format";
import { deploymentChanging, keys, useDeployments } from "../../lib/queries";
import { deploymentStatus } from "../../lib/status";
import { useAppContext } from "./AppLayout";

/** When a deployment reached its final (or current) state. */
export function finishedAt(d: Schemas["Deployment"]): string | null {
  return d.live_at ?? d.failed_at ?? d.canceled_at ?? (d.status === "built" ? d.built_at : null);
}

/** "build", "config", or "rollback to #3". */
export function kindLabel(d: Schemas["Deployment"]): string {
  if (d.kind === "rollback") return d.rollback_to ? `Rollback to #${d.rollback_to}` : "Rollback";
  if (d.kind === "config") return "Environment change";
  return "Build";
}

/** Whether rolling back to d can work: it was live once and its image still exists. */
export function canRollBackTo(d: Schemas["Deployment"], live: number | null): boolean {
  return d.number !== live && d.live_at !== null && d.image_digest !== null && !d.image_deleted;
}

/** The app's deployments, newest first, with rollback. */
export function Deployments() {
  const { ws, slug, app } = useAppContext();
  const deployments = useDeployments(ws, slug);
  const [target, setTarget] = useState<Schemas["Deployment"] | null>(null);
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const notify = useToast();

  const rollback = async (to: number) => {
    const created = await unwrap(
      client.POST("/api/v1/workspaces/{slug}/apps/{app}/rollback", {
        params: { path: { slug: ws, app: slug } },
        body: { to },
      }),
    );
    await queryClient.invalidateQueries({ queryKey: keys.app(ws, slug) });
    notify(`Rolling back to #${to} as deployment #${created.number}.`);
    await navigate(`${created.number}`);
  };

  if (deployments.isPending) return <Loading label="Loading deployments" />;
  if (deployments.isError)
    return <ErrorState error={deployments.error} onRetry={() => void deployments.refetch()} />;
  if (deployments.items.length === 0) {
    return (
      <EmptyState title="No deployments yet">
        <p>
          Run <code>nook deploy</code> in the app&apos;s folder to build and release it.
        </p>
      </EmptyState>
    );
  }
  return (
    <>
      <Table label="Deployments">
        <thead>
          <tr>
            <Th>Deployment</Th>
            <Th>Status</Th>
            <Th>Started</Th>
            <Th>Duration</Th>
            <Th>Image</Th>
            <Th>
              <span className="sr-only">Actions</span>
            </Th>
          </tr>
        </thead>
        <tbody>
          {deployments.items.map((d) => {
            const end = finishedAt(d);
            const changing = deploymentChanging(d.status);
            return (
              <tr key={d.number} className="hover:bg-subtle/60">
                <Td>
                  <Link to={String(d.number)} className="font-medium hover:underline">
                    #{d.number}
                  </Link>
                  <div className="text-xs text-muted">{kindLabel(d)}</div>
                </Td>
                <Td>
                  <StatusBadge status={deploymentStatus(d.status)} />
                  {d.number === app.live_deployment && d.status !== "live" ? (
                    <span className="ml-2 text-xs text-muted">serving</span>
                  ) : null}
                </Td>
                <Td className="whitespace-nowrap text-muted">
                  <time dateTime={d.created_at} title={absoluteTime(d.created_at)}>
                    {relativeTime(d.created_at)}
                  </time>
                  {d.created_by ? <div className="text-xs">by {d.created_by}</div> : null}
                </Td>
                <Td className="whitespace-nowrap text-muted">
                  {end ? duration(d.created_at, end) : changing ? "In progress" : ""}
                </Td>
                <Td>
                  {d.image_digest ? (
                    <code
                      className={`text-xs ${d.image_deleted ? "text-muted line-through" : ""}`}
                      title={d.image_digest}
                    >
                      {short(d.image_digest)}
                    </code>
                  ) : null}
                </Td>
                <Td className="text-right whitespace-nowrap">
                  {changing ? (
                    <Link to={String(d.number)} className="mr-2 text-xs text-accent hover:underline">
                      Live log
                    </Link>
                  ) : null}
                  {canRollBackTo(d, app.live_deployment) ? (
                    <Button
                      size="sm"
                      onClick={() => {
                        setTarget(d);
                      }}
                    >
                      Roll back
                    </Button>
                  ) : null}
                </Td>
              </tr>
            );
          })}
        </tbody>
      </Table>
      <LoadMore query={deployments} />
      {target ? (
        <ConfirmDialog
          title={`Roll back to deployment #${target.number}?`}
          confirmLabel={`Roll back to #${target.number}`}
          tone="primary"
          onConfirm={() => rollback(target.number)}
          onClose={() => {
            setTarget(null);
          }}
        >
          A new deployment releases #{target.number}&apos;s image with the environment it ran with. The
          current version keeps serving until the new one is healthy.
        </ConfirmDialog>
      ) : null}
    </>
  );
}
