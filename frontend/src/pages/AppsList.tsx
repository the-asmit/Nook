import { Link, useParams } from "react-router";

import { StatusBadge } from "../components/Badge";
import { CommandBlock, CopyButton } from "../components/Copy";
import { ExternalLink } from "../components/Icons";
import { PageHeader, Table, Td, Th } from "../components/Layout";
import { LoadMore } from "../components/LoadMore";
import { EmptyState, ErrorState, Loading } from "../components/States";
import { absoluteTime, relativeTime } from "../lib/format";
import { useApps, useWorkspace } from "../lib/queries";
import { useTitle } from "../lib/session";
import { appStatus, deploymentStatus } from "../lib/status";

/** The workspace's apps with their status, URL and newest deployment. */
export function AppsList() {
  const { ws = "" } = useParams();
  const workspace = useWorkspace(ws);
  const apps = useApps(ws);
  useTitle("Apps", workspace.data?.name);

  if (workspace.isError)
    return <ErrorState error={workspace.error} onRetry={() => void workspace.refetch()} />;
  return (
    <>
      <PageHeader title="Apps" description={workspace.data ? `Apps in ${workspace.data.name}.` : undefined} />
      {apps.isPending ? (
        <Loading label="Loading apps" />
      ) : apps.isError ? (
        <ErrorState error={apps.error} onRetry={() => void apps.refetch()} />
      ) : apps.items.length === 0 ? (
        <EmptyState title="No apps yet">
          <p>Deploy one from a folder with a Dockerfile, using the nook CLI:</p>
          <div className="mx-auto max-w-lg space-y-2 text-left">
            <CommandBlock command={`nook init --workspace ${ws}`} />
            <CommandBlock command="nook deploy" />
          </div>
          <p className="text-xs">
            <code>nook init</code> writes nook.toml; <code>nook deploy</code> builds the image and prints the
            app&apos;s URL.
          </p>
        </EmptyState>
      ) : (
        <>
          <Table label="Apps">
            <thead>
              <tr>
                <Th>Name</Th>
                <Th>Status</Th>
                <Th>URL</Th>
                <Th>Deployment</Th>
                <Th>Last deploy</Th>
              </tr>
            </thead>
            <tbody>
              {apps.items.map((app) => {
                const latest = app.latest_deployment;
                const host = app.url ? new URL(app.url).host : "";
                return (
                  <tr key={app.id} className="hover:bg-subtle/60">
                    <Td>
                      <Link to={`apps/${app.slug}`} className="font-medium text-fg hover:underline">
                        {app.name || app.slug}
                      </Link>
                      {app.name && app.name !== app.slug ? (
                        <div className="font-mono text-xs text-muted">{app.slug}</div>
                      ) : null}
                    </Td>
                    <Td>
                      <StatusBadge status={appStatus(app, latest)} />
                    </Td>
                    <Td>
                      {app.url ? (
                        <span className="inline-flex max-w-72 items-center gap-1">
                          <a
                            href={app.url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex min-w-0 items-center gap-1 text-muted hover:text-fg"
                          >
                            <span className="truncate font-mono text-xs">{host}</span>
                            <ExternalLink className="size-3.5 shrink-0" />
                            <span className="sr-only">(opens in a new tab)</span>
                          </a>
                          <CopyButton value={app.url} label={`Copy the URL of ${app.slug}`} />
                        </span>
                      ) : null}
                    </Td>
                    <Td className="whitespace-nowrap">
                      {app.live_deployment !== null ? (
                        <Link
                          to={`apps/${app.slug}/deployments/${app.live_deployment}`}
                          className="hover:underline"
                        >
                          #{app.live_deployment}
                        </Link>
                      ) : (
                        <span className="text-muted">None</span>
                      )}
                      {latest && latest.number !== app.live_deployment ? (
                        <span className="ml-2">
                          <StatusBadge
                            status={{
                              ...deploymentStatus(latest.status),
                              label: `#${latest.number} ${deploymentStatus(latest.status).label.toLowerCase()}`,
                            }}
                          />
                        </span>
                      ) : null}
                    </Td>
                    <Td className="whitespace-nowrap text-muted">
                      {latest ? (
                        <>
                          <time dateTime={latest.created_at} title={absoluteTime(latest.created_at)}>
                            {relativeTime(latest.created_at)}
                          </time>
                          {latest.created_by ? <div className="text-xs">by {latest.created_by}</div> : null}
                        </>
                      ) : (
                        "Never"
                      )}
                    </Td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
          <LoadMore query={apps} />
        </>
      )}
    </>
  );
}
