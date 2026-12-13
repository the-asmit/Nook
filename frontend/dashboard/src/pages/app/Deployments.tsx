import { useQueryClient } from "@tanstack/react-query";
import {
  Table,
  Presence,
  ConfirmDialog,
  CommandBlock,
  duration,
  EmptyState,
  ErrorState,
  LoadMore,
  Panel,
  RelativeTime,
  short,
  SkeletonTable,
  StatusLabel,
  Td,
  Th,
  Tr,
  useToast,
  RowActions,
} from "@nook/ui";
import { useState } from "react";
import { Link, useNavigate } from "react-router";

import { client, type Schemas, unwrap } from "../../api/client";
import { deploymentChanging, keys, useDeployments } from "../../lib/queries";
import { deploymentStatus } from "../../lib/status";
import { useAppContext } from "./AppLayout";
import { startedBy } from "../../lib/starter";

/** When a deployment reached its final (or current) state. */
export function finishedAt(d: Schemas["Deployment"]): string | null {
  return d.live_at ?? d.failed_at ?? d.canceled_at ?? (d.status === "built" ? d.built_at : null);
}

/** "Build", "Environment change", or "Rollback to #3". */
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
    notify(`Rolling back to #${to} as deployment #${created.number}`);
    await navigate(`${created.number}`);
  };

  if (deployments.isPending) return <SkeletonTable label="Loading deployments" columns={7} />;
  if (deployments.isError)
    return <ErrorState error={deployments.error} onRetry={() => void deployments.refetch()} />;
  if (deployments.items.length === 0) {
    return (
      <EmptyState title="No deployments yet" art="deployments">
        <p>Build and release the app from its folder:</p>
        <div className="mx-auto max-w-sm">
          <CommandBlock command="nook deploy" />
        </div>
      </EmptyState>
    );
  }
  return (
    <Panel
      title="Deployments"
      description="Every build, environment change and rollback, newest first. Roll back to any deployment that was live and still has its image."
      flush
    >
      <Table flush label="Deployments">
        <thead>
          <tr>
            <Th>Deployment</Th>
            <Th>Kind</Th>
            <Th>Status</Th>
            <Th>Started</Th>
            <Th>By</Th>
            <Th>Duration</Th>
            <Th>Image</Th>
            <Th className="text-right">
              <span className="sr-only">Actions</span>
            </Th>
          </tr>
        </thead>
        <tbody>
          {deployments.items.map((d) => {
            const end = finishedAt(d);
            const changing = deploymentChanging(d, app);
            return (
              <Tr key={d.number}>
                {/* One line per deployment: every value has its own column. */}
                <Td className="whitespace-nowrap">
                  <Link to={String(d.number)} className="font-mono text-sm text-fg hover:underline">
                    #{d.number}
                  </Link>
                </Td>
                <Td className="whitespace-nowrap text-secondary">{kindLabel(d)}</Td>
                <Td className="whitespace-nowrap">
                  <StatusLabel status={deploymentStatus(d.status)} />
                  {d.number === app.live_deployment && d.status !== "live" ? (
                    <span className="ml-2 text-xs text-muted">serving</span>
                  ) : null}
                </Td>
                <Td className="whitespace-nowrap">
                  <RelativeTime at={d.created_at} />
                </Td>
                <Td className="max-w-56 truncate whitespace-nowrap text-secondary" title={startedBy(d)}>
                  {startedBy(d)}
                </Td>
                <Td className="whitespace-nowrap text-secondary">
                  {end ? duration(d.created_at, end) : changing ? "In progress" : ""}
                </Td>
                <Td className="whitespace-nowrap">
                  {d.image_digest ? (
                    <span className="font-mono text-xs text-secondary" title={d.image_digest}>
                      {short(d.image_digest)}
                      {d.image_deleted ? <span className="ml-2 font-sans text-muted">removed</span> : null}
                    </span>
                  ) : null}
                </Td>
                <Td className="text-right whitespace-nowrap">
                  {changing ? (
                    <Link to={String(d.number)} className="text-sm text-link hover:underline">
                      Follow the log
                    </Link>
                  ) : canRollBackTo(d, app.live_deployment) ? (
                    <RowActions
                      name={`#${d.number}`}
                      actions={[
                        {
                          label: "Roll back",
                          accessibleLabel: `Roll back to #${d.number}`,
                          onSelect: () => {
                            setTarget(d);
                          },
                        },
                      ]}
                    />
                  ) : null}
                </Td>
              </Tr>
            );
          })}
        </tbody>
      </Table>
      <div className="px-5 pb-4 empty:hidden">
        <LoadMore query={deployments} />
      </div>
      <Presence>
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
      </Presence>
    </Panel>
  );
}
