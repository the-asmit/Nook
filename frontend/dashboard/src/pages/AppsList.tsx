import {
  Presence,
  Button,
  CommandBlock,
  CopyButton,
  Dialog,
  EmptyState,
  ErrorState,
  Icon,
  LoadMore,
  PageHeader,
  Plus,
  RelativeTime,
  SkeletonTable,
  StatusLabel,
  StatusLamp,
  Table,
  Td,
  Th,
  Tr,
} from "@nook/ui";
import { Fragment } from "react";
import { Link, useParams } from "react-router";

import { SleepHelp } from "../components/help";
import { isNotFound, type Schemas } from "../api/client";
import { addressParts } from "../lib/address";
import { useApps, useWorkspace } from "../lib/queries";
import { NotFound } from "./NotFound";
import { useTitle } from "../lib/session";
import { useFlag } from "../lib/useFlag";
import { appStatus, deploymentStatus } from "../lib/status";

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

/** The app's full address in mono, with copy (it wraps rather than hides). */
function Address({ app }: { app: Schemas["AppListItem"] }) {
  if (!app.url) return <span className="text-muted">None</span>;
  return (
    <span className="flex items-start gap-1">
      <a
        href={app.url}
        target="_blank"
        rel="noreferrer"
        className="min-w-0 py-1 font-mono text-xs break-words text-secondary transition-colors duration-150 hover:text-fg"
      >
        {addressParts(app.url).map((part, i) => (
          <Fragment key={i}>
            {i > 0 ? <wbr /> : null}
            {part}
          </Fragment>
        ))}
        <span className="sr-only"> (opens in a new tab)</span>
      </a>
      <CopyButton value={app.url} label={`Copy the address of ${app.slug}`} />
    </span>
  );
}

function Deployment({ app }: { app: Schemas["AppListItem"] }) {
  const latest = app.latest_deployment;
  const pending = latest && latest.number !== app.live_deployment ? latest : null;
  return (
    <div className="space-y-1">
      {app.live_deployment !== null ? (
        <Link
          to={`apps/${app.slug}/deployments/${app.live_deployment}`}
          className="font-mono text-sm text-fg hover:underline"
        >
          #{app.live_deployment}
        </Link>
      ) : (
        <span className="text-muted">None live</span>
      )}
      {pending ? (
        <Link
          to={`apps/${app.slug}/deployments/${pending.number}`}
          className="flex items-center gap-2 text-xs text-secondary hover:text-fg"
          title={deploymentStatus(pending.status).detail}
        >
          <StatusLamp tone={deploymentStatus(pending.status).tone} />
          <span>
            <span className="font-mono">#{pending.number}</span>{" "}
            {deploymentStatus(pending.status).label.toLowerCase()}
          </span>
        </Link>
      ) : null}
    </div>
  );
}

function AppName({ app }: { app: Schemas["AppListItem"] }) {
  return (
    <Link to={`apps/${app.slug}`} className="text-sm font-medium text-fg hover:underline">
      {app.name || app.slug}
    </Link>
  );
}

function AppStatus({ app }: { app: Schemas["AppListItem"] }) {
  return (
    <div className="text-right lg:text-left">
      <StatusLabel status={appStatus(app, app.latest_deployment)} />
      {app.health === "sleeping" ? (
        <p className="mt-0.5 text-xs text-muted">Wakes on the next visit</p>
      ) : null}
    </div>
  );
}

function LastDeploy({ app }: { app: Schemas["AppListItem"] }) {
  const latest = app.latest_deployment;
  if (!latest) return <span className="text-muted">Never</span>;
  return (
    <>
      <RelativeTime at={latest.created_at} />
      {latest.created_by ? <p className="mt-0.5 text-xs text-muted">{latest.created_by}</p> : null}
    </>
  );
}

/** The workspace's apps with their status, address and newest deployment. */
export function AppsList() {
  const { ws = "" } = useParams();
  const workspace = useWorkspace(ws);
  const apps = useApps(ws);
  const [deploying, setDeploying] = useFlag("deploy");
  useTitle("Apps", workspace.data?.name);

  // Not a member (or no such workspace): the not-found page, never a retry.
  if (isNotFound(workspace.error) || isNotFound(apps.error))
    return <NotFound message="Workspace not found" />;
  if (workspace.isError)
    return <ErrorState error={workspace.error} onRetry={() => void workspace.refetch()} />;
  const name = workspace.data?.name ?? ws;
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
        <EmptyState title="No apps in this workspace yet">
          <p>Deploy one from a folder with a Dockerfile using the nook CLI.</p>
          <div className="mx-auto max-w-lg">
            <DeploySteps ws={ws} />
          </div>
        </EmptyState>
      ) : (
        <>
          {/* Wide screens: a table. Narrow screens: one card per app. */}
          <div className="hidden lg:block">
            <Table label="Apps">
              <thead>
                <tr>
                  <Th>App</Th>
                  <Th>
                    <span className="inline-flex items-center gap-1">
                      Status <SleepHelp />
                    </span>
                  </Th>
                  <Th>Address</Th>
                  <Th>Deployment</Th>
                  <Th>Last deploy</Th>
                </tr>
              </thead>
              <tbody>
                {apps.items.map((app) => (
                  <Tr key={app.id}>
                    <Td className="whitespace-nowrap">
                      <AppName app={app} />
                    </Td>
                    <Td className="whitespace-nowrap">
                      <AppStatus app={app} />
                    </Td>
                    <Td className="min-w-64">
                      <Address app={app} />
                    </Td>
                    <Td className="whitespace-nowrap">
                      <Deployment app={app} />
                    </Td>
                    <Td className="whitespace-nowrap">
                      <LastDeploy app={app} />
                    </Td>
                  </Tr>
                ))}
              </tbody>
            </Table>
          </div>
          <ul className="space-y-3 lg:hidden" aria-label="Apps">
            {apps.items.map((app) => (
              <li key={app.id} className="rounded-lg border border-line bg-surface px-4 py-4">
                <div className="flex items-start justify-between gap-3">
                  <AppName app={app} />
                  <AppStatus app={app} />
                </div>
                <div className="mt-3">
                  <Address app={app} />
                </div>
                <dl className="mt-3 grid grid-cols-2 gap-3 text-sm">
                  <div>
                    <dt className="text-muted">Deployment</dt>
                    <dd className="mt-0.5">
                      <Deployment app={app} />
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted">Last deploy</dt>
                    <dd className="mt-0.5">
                      <LastDeploy app={app} />
                    </dd>
                  </div>
                </dl>
              </li>
            ))}
          </ul>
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
