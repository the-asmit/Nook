import {
  Button,
  CommandBlock,
  CopyButton,
  Dialog,
  EmptyState,
  ErrorState,
  Filter,
  Icon,
  LoadMore,
  PageHeader,
  Plus,
  Presence,
  RelativeTime,
  SkeletonTable,
  StatusLabel,
  StatusLamp,
  Table,
  Td,
  Th,
  Tr,
} from "@nook/ui";
import { useState } from "react";
import { Link, useParams } from "react-router";

import { SleepHelp } from "../components/help";
import { isNotFound, type Schemas } from "../api/client";
import { useApps, useWorkspace } from "../lib/queries";
import { useTitle } from "../lib/session";
import { appStatus, deploymentStatus } from "../lib/status";
import { useFlag } from "../lib/useFlag";
import { type AppGroup, appGroup, groupCounts } from "./apps/groups";
import { AppsUsage, holdsMemory, memory } from "./apps/AppsUsage";
import { startedBy } from "../lib/starter";
import { AppRowActions } from "./apps/AppRowActions";
import { NotFound } from "./NotFound";

/** How apps get here: the CLI, from a folder with a Dockerfile. */
function DeploySteps({ ws }: { ws: string }) {
  return (
    <ol className="space-y-4 text-left text-base text-secondary">
      <li>
        <p className="mb-2">In a folder with a Dockerfile, create nook.toml for this workspace:</p>
        <CommandBlock command={`nook init --workspace ${ws}`} />
      </li>
      <li>
        <p className="mb-2">Build the image and release it. The command ends with the app&apos;s address:</p>
        <CommandBlock command="nook deploy" />
      </li>
    </ol>
  );
}

function DeployDialog({ ws, onClose }: { ws: string; onClose: () => void }) {
  return (
    <Dialog
      title="Deploy an app"
      description="Apps are deployed from your machine or CI with the nook CLI. Run nook login once first."
      onClose={onClose}
      footer={
        <Button variant="primary" onClick={onClose}>
          Done
        </Button>
      }
    >
      <DeploySteps ws={ws} />
    </Dialog>
  );
}

/** The app's name and its address: one line, cut with an ellipsis, copyable. */
function AppCell({ app }: { app: Schemas["AppListItem"] }) {
  const host = app.url ? app.url.replace(/^https?:\/\//, "").replace(/\/$/, "") : "";
  return (
    <div className="min-w-0">
      <Link to={`apps/${app.slug}`} className="text-sm font-medium text-fg hover:underline" translate="no">
        {app.name || app.slug}
      </Link>
      {app.url ? (
        <span className="mt-0.5 flex min-w-0 items-center gap-0.5">
          <a
            href={app.url}
            target="_blank"
            rel="noreferrer"
            title={host}
            translate="no"
            className="min-w-0 truncate font-mono text-xs text-muted transition-colors duration-150 hover:text-fg"
          >
            {host}
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
          <CopyButton value={app.url} label={`Copy the address of ${app.slug}`} />
        </span>
      ) : (
        <p className="mt-0.5 text-xs text-muted">No address yet</p>
      )}
    </div>
  );
}

function AppStatus({ app }: { app: Schemas["AppListItem"] }) {
  return (
    <div>
      <StatusLabel status={appStatus(app, app.latest_deployment)} />
      {app.health === "sleeping" ? (
        <p className="mt-0.5 text-xs text-muted">Wakes on the next visit</p>
      ) : null}
    </div>
  );
}

/** The newest deployment: its number and status, when and by whom. */
function Latest({ app }: { app: Schemas["AppListItem"] }) {
  const latest = app.latest_deployment;
  if (!latest)
    return (
      <div>
        <span className="text-muted">Not deployed</span>
        <p className="mt-0.5 text-xs text-muted">Run nook deploy in its folder</p>
      </div>
    );
  const status = deploymentStatus(latest.status);
  const serving =
    latest.number !== app.live_deployment && app.live_deployment !== null
      ? ` · #${app.live_deployment} serves`
      : "";
  return (
    <div>
      <Link
        to={`apps/${app.slug}/deployments/${latest.number}`}
        className="inline-flex items-center gap-2 text-sm text-fg hover:underline"
        title={status.detail}
      >
        <span className="font-mono">#{latest.number}</span>
        <StatusLamp tone={status.tone} />
        {status.label}
      </Link>
      <p className="mt-0.5 text-xs whitespace-nowrap text-muted">
        <RelativeTime at={latest.created_at} />
        {` · ${startedBy(latest)}`}
        {serving}
      </p>
    </div>
  );
}

/** Reserved memory, or why the app holds none now. */
function Memory({ app }: { app: Schemas["AppListItem"] }) {
  if (holdsMemory.has(app.health)) return <span className="tabular-nums">{memory(app.memory_mb)}</span>;
  const why =
    app.health === "sleeping"
      ? "Released while asleep"
      : app.health === "not_deployed"
        ? "Reserved once deployed"
        : app.health === "crashed"
          ? "Released after the crash"
          : "Released while stopped";
  return (
    <div>
      <span className="text-muted tabular-nums">{memory(app.memory_mb)}</span>
      <p className="mt-0.5 text-xs whitespace-nowrap text-muted">{why}</p>
    </div>
  );
}

const accessLabel = { workspace: "Workspace", restricted: "Restricted", public: "Public" } as const;

/** The workspace's apps with their status, address and newest deployment. */
export function AppsList() {
  const { ws = "" } = useParams();
  const workspace = useWorkspace(ws);
  const apps = useApps(ws);
  const [deploying, setDeploying] = useFlag("deploy");
  const [filter, setFilter] = useState<AppGroup | "all">("all");
  useTitle("Apps", workspace.data?.name);

  // Not a member (or no such workspace): the not-found page, never a retry.
  if (isNotFound(workspace.error) || isNotFound(apps.error))
    return <NotFound message="Workspace not found" />;
  if (workspace.isError)
    return <ErrorState error={workspace.error} onRetry={() => void workspace.refetch()} />;
  const name = workspace.data?.name ?? ws;
  const counts = groupCounts(apps.items);
  const shown = filter === "all" ? apps.items : apps.items.filter((a) => appGroup(a) === filter);
  return (
    <>
      <PageHeader
        title="Apps"
        description={`The internal tools running in ${name}, each at its own private address`}
        actions={
          <Button
            variant="primary"
            icon={<Icon icon={Plus} />}
            onClick={() => {
              setDeploying(true);
            }}
          >
            Deploy an app
          </Button>
        }
      />
      {apps.isPending ? (
        <SkeletonTable label="Loading apps" columns={5} />
      ) : apps.isError ? (
        <ErrorState error={apps.error} onRetry={() => void apps.refetch()} />
      ) : apps.items.length === 0 ? (
        <EmptyState title="No apps in this workspace yet" art="apps">
          <p>Deploy one from a folder with a Dockerfile using the nook CLI.</p>
          <div className="mx-auto max-w-lg">
            <DeploySteps ws={ws} />
          </div>
        </EmptyState>
      ) : (
        <>
          <AppsUsage ws={ws} apps={apps.items} complete={!apps.hasNextPage} />
          <div className="mb-4">
            <Filter
              label="Show apps"
              value={filter}
              onChange={setFilter}
              options={[
                { value: "all", label: "All", count: apps.items.length },
                { value: "running", label: "Running", count: counts.running },
                { value: "sleeping", label: "Sleeping", count: counts.sleeping },
                { value: "attention", label: "Needs attention", count: counts.attention },
                { value: "stopped", label: "Stopped", count: counts.stopped },
              ]}
            />
          </div>
          {shown.length === 0 ? (
            <EmptyState title="No apps here" art="search">
              <p>None of the loaded apps match this filter.</p>
            </EmptyState>
          ) : (
            <>
              {/* Wide screens: a table. Narrow screens: one stacked row per app. */}
              <div className="hidden lg:block">
                <Table label="Apps">
                  <thead>
                    <tr>
                      <Th className="w-[34%]">App</Th>
                      <Th>
                        <span className="inline-flex items-center gap-1">
                          Status <SleepHelp />
                        </span>
                      </Th>
                      <Th>Latest deployment</Th>
                      <Th className="text-right">Memory</Th>
                      <Th>Access</Th>
                      <Th>
                        <span className="sr-only">Actions</span>
                      </Th>
                    </tr>
                  </thead>
                  <tbody>
                    {shown.map((app) => (
                      <Tr key={app.id} resting={app.health === "sleeping"}>
                        <Td className="max-w-0">
                          <AppCell app={app} />
                        </Td>
                        <Td className="whitespace-nowrap">
                          <AppStatus app={app} />
                        </Td>
                        <Td>
                          <Latest app={app} />
                        </Td>
                        <Td className="text-right whitespace-nowrap">
                          <Memory app={app} />
                        </Td>
                        <Td className="whitespace-nowrap">{accessLabel[app.access_mode ?? "workspace"]}</Td>
                        <Td className="w-14 text-right">
                          <AppRowActions ws={ws} app={app} />
                        </Td>
                      </Tr>
                    ))}
                  </tbody>
                </Table>
              </div>
              <ul
                className="nook-stagger overflow-hidden rounded-lg border border-line bg-surface shadow-card lg:hidden"
                aria-label="Apps"
              >
                {shown.map((app) => (
                  <li
                    key={app.id}
                    className={`nook-wakeable relative animate-row-in border-b border-line px-4 py-4 last:border-b-0 ${
                      app.health === "sleeping" ? "nook-resting" : ""
                    }`}
                  >
                    {/* The row's actions sit in the same place on every row. */}
                    <div className="absolute top-3 right-3">
                      <AppRowActions ws={ws} app={app} />
                    </div>
                    <div className="pr-12">
                      <AppCell app={app} />
                    </div>
                    <dl className="mt-3 grid grid-cols-[6.5rem_1fr] gap-x-3 gap-y-2 text-sm">
                      <dt className="text-muted">Status</dt>
                      <dd>
                        <AppStatus app={app} />
                      </dd>
                      <dt className="text-muted">Deployment</dt>
                      <dd>
                        <Latest app={app} />
                      </dd>
                      <dt className="text-muted">Memory</dt>
                      <dd>
                        <Memory app={app} />
                      </dd>
                    </dl>
                  </li>
                ))}
              </ul>
            </>
          )}
          <LoadMore query={apps} />
        </>
      )}
      <Presence>
        {deploying ? (
          <DeployDialog
            ws={ws}
            onClose={() => {
              setDeploying(false);
            }}
          />
        ) : null}
      </Presence>
    </>
  );
}
