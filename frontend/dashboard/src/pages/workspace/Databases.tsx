import {
  Table,
  bytes,
  CommandBlock,
  EmptyState,
  ErrorState,
  PageHeader,
  Panel,
  RelativeTime,
  SkeletonTable,
  StatusLabel,
  Td,
  Th,
  Tr,
} from "@nook/ui";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router";

import { BackupHelp } from "../../components/help";
import { client, type Schemas, unwrap } from "../../api/client";
import { keys, poll } from "../../lib/queries";
import { useTitle } from "../../lib/session";
import type { Status } from "../../lib/status";
import { useWorkspaceContext } from "./WorkspaceLayout";

/** A database's state as a label, lamp and explanation. */
export function databaseStatus(d: Schemas["Database"]): Status {
  if (d.state === "creating") return { label: "Creating", tone: "busy" };
  if (d.state === "deleting") return { label: "Deleting", tone: "busy" };
  if (d.available) return { label: "Available", tone: "ok" };
  return { label: "Unavailable", tone: "bad", detail: "The database server is not running" };
}

/** Every app database in the workspace, with size, connections and backups. */
export function Databases() {
  const workspace = useWorkspaceContext();
  useTitle("Databases", workspace.name);
  const databases = useQuery({
    queryKey: keys.databases(workspace.slug),
    queryFn: () =>
      unwrap(
        client.GET("/api/v1/workspaces/{slug}/databases", { params: { path: { slug: workspace.slug } } }),
      ),
    refetchInterval: (q) =>
      q.state.data?.items.some((d) => d.state !== "ready") ? poll.changing : poll.steady,
  });
  return (
    <>
      <PageHeader
        title="Databases"
        meta={<BackupHelp />}
        description="Each app can have its own PostgreSQL database, backed up continuously by Nook"
      />
      {databases.isPending ? (
        <SkeletonTable label="Loading databases" columns={5} rows={3} />
      ) : databases.isError ? (
        <ErrorState error={databases.error} onRetry={() => void databases.refetch()} />
      ) : databases.data.items.length === 0 ? (
        <EmptyState title="No app has a database yet" art="databases">
          <p>
            Open an app and create one on its Database tab, or with the CLI. Nook sets DATABASE_URL and
            redeploys the app.
          </p>
          <div className="mx-auto max-w-sm text-left">
            <CommandBlock command={`nook db create <app> --workspace ${workspace.slug}`} />
          </div>
        </EmptyState>
      ) : (
        <Panel flush>
          <Table flush label="Databases">
            <thead>
              <tr>
                <Th>App</Th>
                <Th>Status</Th>
                <Th className="text-right">Size</Th>
                <Th className="text-right">Connections</Th>
                <Th>Last backup</Th>
              </tr>
            </thead>
            <tbody>
              {databases.data.items.map((d) => (
                <Tr key={d.name}>
                  <Td>
                    <Link
                      to={`/w/${workspace.slug}/apps/${d.app}/database`}
                      className="font-medium text-fg hover:underline"
                    >
                      {d.app}
                    </Link>
                    <p className="mt-0.5 font-mono text-xs text-muted">{d.name}</p>
                  </Td>
                  <Td className="whitespace-nowrap">
                    <StatusLabel status={databaseStatus(d)} />
                    {d.last_error ? (
                      <p className="mt-0.5 max-w-xs truncate text-xs text-muted" title={d.last_error}>
                        {d.last_error}
                      </p>
                    ) : null}
                  </Td>
                  <Td className="text-right whitespace-nowrap">{bytes(d.size_bytes)}</Td>
                  <Td className="text-right whitespace-nowrap text-secondary">
                    {d.connections} of {d.connection_limit}
                  </Td>
                  <Td className="whitespace-nowrap text-secondary">
                    <RelativeTime at={d.server?.last_backup_at} empty="None yet" />
                  </Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        </Panel>
      )}
    </>
  );
}
