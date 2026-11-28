import { Link, Outlet, useOutletContext, useParams } from "react-router";

import { ApiError, type Schemas } from "../../api/client";
import { StatusBadge } from "../../components/Badge";
import { CopyButton } from "../../components/Copy";
import { ExternalLink } from "../../components/Icons";
import { PageHeader } from "../../components/Layout";
import { ErrorState, Loading } from "../../components/States";
import { TabNav } from "../../components/Tabs";
import type { Role } from "../../lib/roles";
import { useApp, useDeployments, useWorkspace } from "../../lib/queries";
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
}

export function useAppContext(): AppContext {
  return useOutletContext<AppContext>();
}

/** An app's header (name, status, URL) and its tabs. */
export function AppLayout() {
  const { ws = "", app: slug = "" } = useParams();
  const workspace = useWorkspace(ws);
  const app = useApp(ws, slug);
  const deployments = useDeployments(ws, slug);
  useTitle(app.data?.name ?? slug, workspace.data?.name);

  if (app.isPending) return <Loading label="Loading app" />;
  if (app.isError) {
    if (app.error instanceof ApiError && app.error.status === 404)
      return <NotFound message="App not found." />;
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
  };
  return (
    <>
      <PageHeader
        eyebrow={
          <Link to={`/w/${ws}`} className="hover:text-fg">
            {workspace.data?.name ?? ws} / Apps
          </Link>
        }
        title={
          <span className="flex items-center gap-3">
            {app.data.name || app.data.slug}
            <StatusBadge status={appStatus(app.data, latest)} />
          </span>
        }
        description={
          app.data.url ? (
            <span className="inline-flex items-center gap-1">
              <a
                href={app.data.url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 font-mono text-xs hover:text-fg"
              >
                {app.data.url}
                <ExternalLink className="size-3.5" />
                <span className="sr-only">(opens in a new tab)</span>
              </a>
              <CopyButton value={app.data.url} label="Copy the app's URL" />
            </span>
          ) : undefined
        }
      />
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
