import {
  Presence,
  ArrowUpRight,
  Button,
  ButtonLink,
  CopyButton,
  ErrorState,
  Icon,
  InlineError,
  PageHeader,
  SkeletonPanel,
  StatusLabel,
  TabNav,
} from "@nook/ui";
import { useState } from "react";
import { Outlet, useOutletContext, useParams } from "react-router";

import { ApiError, type Schemas } from "../../api/client";
import { StopHelp } from "../../components/help";
import { StopDialog } from "../../components/StopDialog";
import { RootWarning } from "./RunAsRoot";
import type { Role } from "../../lib/roles";
import { useApp, useDeployments, useWorkspace } from "../../lib/queries";
import { useRuntime } from "../../lib/runtime";
import { useTitle } from "../../lib/session";
import { appStatus } from "../../lib/status";
import { NotFound } from "../NotFound";

/** What every app tab gets from the layout. */
export interface AppContext {
  ws: string;
  slug: string;
  app: Schemas["AppDetail"];
  role: Role | undefined;
  workspace: Schemas["Workspace"] | undefined;
  /** The newest deployments (newest first). */
  deployments: Schemas["Deployment"][];
}

export function useAppContext(): AppContext {
  return useOutletContext<AppContext>();
}

/** Start, stop and wake: the app's runtime controls (any member). */
function RuntimeActions({ ws, slug, app }: { ws: string; slug: string; app: Schemas["AppDetail"] }) {
  const { start, wake, stop } = useRuntime(ws, slug);
  const [confirmStop, setConfirmStop] = useState(false);
  const stopped = app.desired_state === "stopped";
  return (
    <>
      {app.health === "sleeping" ? (
        <Button
          loading={wake.isPending}
          onClick={() => {
            wake.mutate();
          }}
        >
          Wake
        </Button>
      ) : null}
      {stopped ? (
        <Button
          loading={start.isPending}
          onClick={() => {
            start.mutate();
          }}
        >
          Start
        </Button>
      ) : (
        <Button
          disabled={app.health === "not_deployed"}
          onClick={() => {
            setConfirmStop(true);
          }}
        >
          Stop
        </Button>
      )}
      <StopHelp />
      {start.error || wake.error ? (
        <div className="basis-full">
          <InlineError error={start.error ?? wake.error} />
        </div>
      ) : null}
      <Presence>
        {confirmStop ? (
          <StopDialog
            slug={app.slug}
            onConfirm={stop}
            onClose={() => {
              setConfirmStop(false);
            }}
          />
        ) : null}
      </Presence>
    </>
  );
}

/** An app's header (name, status, address, actions) and its tabs. */
export function AppLayout() {
  const { ws = "", app: slug = "" } = useParams();
  const workspace = useWorkspace(ws);
  const app = useApp(ws, slug);
  const deployments = useDeployments(ws, slug);
  useTitle(app.data?.name ?? slug, workspace.data?.name);

  if (app.isPending) return <SkeletonPanel label="Loading the app" />;
  if (app.isError) {
    if (app.error instanceof ApiError && app.error.status === 404)
      return <NotFound message="App not found" />;
    return <ErrorState error={app.error} onRetry={() => void app.refetch()} />;
  }
  const latest = deployments.items[0] ?? null;
  const base = `/w/${ws}/apps/${slug}`;
  const context: AppContext = {
    ws,
    slug,
    app: app.data,
    role: workspace.data?.role,
    workspace: workspace.data,
    deployments: deployments.items,
  };
  return (
    <>
      <PageHeader
        title={app.data.name || app.data.slug}
        meta={<StatusLabel status={appStatus(app.data, latest)} />}
        description={
          app.data.url ? (
            <span className="flex min-w-0 items-center gap-1">
              <span className="truncate font-mono text-sm text-secondary">{app.data.url}</span>
              <CopyButton value={app.data.url} label="Copy the app's address" />
            </span>
          ) : undefined
        }
        actions={
          <>
            <RuntimeActions ws={ws} slug={slug} app={app.data} />
            {app.data.url ? (
              <ButtonLink
                variant="primary"
                href={app.data.url}
                target="_blank"
                rel="noreferrer"
                icon={<Icon icon={ArrowUpRight} />}
                className="gap-1.5"
              >
                Open app<span className="sr-only"> (opens in a new tab)</span>
              </ButtonLink>
            ) : null}
          </>
        }
      />
      {app.data.run_as_root_allowed ? (
        <div className="-mt-4 mb-6">
          <RootWarning app={app.data} />
        </div>
      ) : null}
      <TabNav
        label="App sections"
        tabs={[
          { to: base, label: "Overview", end: true },
          { to: `${base}/deployments`, label: "Deployments" },
          { to: `${base}/logs`, label: "Logs" },
          { to: `${base}/environment`, label: "Environment" },
          { to: `${base}/access`, label: "Access" },
          { to: `${base}/database`, label: "Database" },
          { to: `${base}/settings`, label: "Settings" },
        ]}
      />
      <Outlet context={context} />
    </>
  );
}
