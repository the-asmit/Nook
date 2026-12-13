import {
  Table,
  Button,
  bytes,
  CopyValue,
  Details,
  EmptyState,
  ErrorState,
  humanDuration,
  InlineError,
  PageHeader,
  Panel,
  RelativeTime,
  SelectField,
  SkeletonPanel,
  StatusLabel,
  Td,
  Th,
  Tr,
  useToast,
} from "@nook/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type SubmitEvent, useState } from "react";

import { BackupHelp } from "../../components/help";
import { clockTime, historyRows } from "./databaseHistory";
import { client, type Schemas, unwrap } from "../../api/client";
import { keys, poll, usePaged } from "../../lib/queries";
import type { Status } from "../../lib/status";

type Server = Schemas["DatabaseServer"];

const states: Record<Server["state"], Status> = {
  starting: { label: "Starting", tone: "busy" },
  running: { label: "Running", tone: "ok" },
  stopping: { label: "Stopping", tone: "busy" },
  fenced: { label: "Fenced", tone: "off", detail: "Replaced by a newer start; apps cannot reach it" },
  removed: { label: "Removed", tone: "off" },
  failed: { label: "Failed", tone: "fail" },
};

/** Why the current server started, in words. */
const started: Record<Server["cause"], string> = {
  first: "The first app database was created",
  failover: "Its previous node stopped answering",
  planned: "An admin moved it to this node",
  retry: "A start failed and was retried",
};

const causes: Record<Server["cause"], string> = {
  first: "First start",
  failover: "Failover",
  planned: "Planned move",
  retry: "Retry after a failed start",
};

/** "Every day", "Every 6 hours". */
export function every(interval: string): string {
  const words = humanDuration(interval);
  return words.startsWith("1 ") && !words.includes(" ", 2) ? `Every ${words.slice(2)}` : `Every ${words}`;
}

/** Earlier starts that no longer matter day to day. */
function past(g: Server): boolean {
  return g.state === "fenced" || g.state === "removed";
}

/** The app database server: archiving, backups, history, planned failover. */
export function AdminDatabase() {
  const queryClient = useQueryClient();
  const notify = useToast();
  const [target, setTarget] = useState("");
  const [history, setHistory] = useState(false);
  const status = useQuery({
    queryKey: keys.dbStatus,
    queryFn: () => unwrap(client.GET("/api/v1/admin/database")),
    refetchInterval: (q) => (q.state.data?.current?.state === "running" ? poll.steady : poll.changing),
  });
  const nodes = usePaged<Schemas["Node"]>(keys.nodes, (cursor) =>
    unwrap(client.GET("/api/v1/nodes", { params: { query: { limit: 100, cursor } } })),
  );
  const failover = useMutation({
    mutationFn: () => unwrap(client.POST("/api/v1/admin/database/failover", { body: { to: target } })),
    onSuccess: (data) => {
      queryClient.setQueryData(keys.dbStatus, data);
      notify(`Moving the server to ${target}. App databases are unavailable until it runs there`);
    },
  });

  const header = (
    <PageHeader
      title="App database server"
      meta={<BackupHelp />}
      description="The one PostgreSQL server that holds every app's database, with continuous WAL archiving and regular base backups"
    />
  );
  if (status.isPending) {
    return (
      <>
        {header}
        <SkeletonPanel label="Loading the database server" />
      </>
    );
  }
  if (status.isError) {
    return (
      <>
        {header}
        <ErrorState error={status.error} onRetry={() => void status.refetch()} />
      </>
    );
  }
  const s = status.data;
  if (!s.enabled) {
    return (
      <>
        {header}
        <EmptyState title="App databases are not set up on this installation" art="databases">
          <p>
            Set NOOK_APPDB_IMAGE on the control plane to the nook-postgres image and restart it. The server
            starts with the first app database.
          </p>
        </EmptyState>
      </>
    );
  }
  const current = s.current;
  const candidates = nodes.items.filter(
    (n) => n.status === "ready" && !n.draining && n.name !== current?.node && !n.database_unavailable_reason,
  );
  const older = s.servers.filter(past);
  const generations = history ? s.servers : s.servers.filter((g) => !past(g));
  const submit = (e: SubmitEvent) => {
    e.preventDefault();
    if (target) failover.mutate();
  };
  return (
    <>
      {header}
      <div className="space-y-6">
        <Panel
          title={
            <span className="flex items-center gap-3">
              Current server
              {current ? <StatusLabel status={states[current.state]} /> : null}
            </span>
          }
          description={`${s.databases} ${s.databases === 1 ? "database" : "databases"}, backed up to ${s.storage}`}
        >
          {current ? (
            <Details
              items={[
                ["Node", current.node],
                ["Started because", started[current.cause]],
                [
                  "Address",
                  current.address && current.port ? (
                    <CopyValue key="a" value={`${current.address}:${current.port}`} />
                  ) : null,
                ],
                ["Size", bytes(current.size_bytes)],
                ["Connections", String(current.connections)],
                ["Running since", <RelativeTime key="r" at={current.running_at} empty="Not running" />],
                ["Last WAL archived", <RelativeTime key="w" at={current.last_archived_at} />],
                ["Archive failures", String(current.archive_failures)],
                ["Last base backup", <RelativeTime key="b" at={current.last_backup_at} empty="None yet" />],
              ]}
            />
          ) : (
            <p className="text-base text-secondary">
              No server runs yet. It starts with the first app database.
            </p>
          )}
          <p className="mt-6 border-t border-line pt-4 text-sm text-secondary">
            A base backup {every(s.backup_interval).toLowerCase()}, each kept {humanDuration(s.retention)}. At
            most {humanDuration(s.archive_timeout)} of writes are at risk if the server&apos;s machine is
            lost.
          </p>
          {current?.last_error ? (
            <p
              role="alert"
              className="mt-4 rounded-md border border-bad/30 bg-bad-surface px-3 py-2 text-sm text-fg"
            >
              {current.last_error}
            </p>
          ) : null}
          {current?.last_backup_error ? (
            <p
              role="alert"
              className="mt-4 rounded-md border border-bad/30 bg-bad-surface px-3 py-2 text-sm text-fg"
            >
              The last backup failed: {current.last_backup_error}
            </p>
          ) : null}
        </Panel>

        {current?.state === "running" ? (
          <Panel
            title="Planned move"
            description="Stops the server cleanly, archives the last WAL and restores it on the chosen node. Nothing is lost, but app databases are unavailable during the move."
          >
            <form onSubmit={submit} className="flex flex-wrap items-end gap-3">
              <div className="w-64">
                <SelectField
                  label="Move to node"
                  value={target}
                  onChange={(e) => {
                    setTarget(e.target.value);
                  }}
                >
                  <option value="">Choose a node</option>
                  {candidates.map((n) => (
                    <option key={n.id} value={n.name}>
                      {n.name}
                    </option>
                  ))}
                </SelectField>
              </div>
              <Button type="submit" variant="primary" loading={failover.isPending} disabled={target === ""}>
                Move the server
              </Button>
            </form>
            {candidates.length === 0 && !nodes.isPending ? (
              <p className="mt-3 text-sm text-secondary">
                No other ready node can host it. Nodes report why on the Nodes page.
              </p>
            ) : null}
            <div className="mt-3 empty:hidden">
              <InlineError error={failover.error} />
            </div>
          </Panel>
        ) : null}

        <Panel
          title="History"
          description="Every start of the server, newest first: after a failover or a move a new one restores from the backups, and the old one is fenced off"
          actions={
            older.length > 0 ? (
              <Button
                size="sm"
                variant="ghost"
                aria-expanded={history}
                onClick={() => {
                  setHistory((h) => !h);
                }}
              >
                {history ? "Hide history" : `Show history (${older.length})`}
              </Button>
            ) : null
          }
          flush
        >
          {generations.length === 0 ? (
            <p className="px-5 py-5 text-base text-secondary">
              No server runs now. Show the history to see earlier ones.
            </p>
          ) : (
            <Table flush label="Server history">
              <thead>
                <tr>
                  <Th>State</Th>
                  <Th>Node</Th>
                  <Th>Cause</Th>
                  <Th>Running since</Th>
                </tr>
              </thead>
              <tbody>
                {historyRows(generations).map((row) =>
                  row.kind === "failed" ? (
                    <Tr key={row.key}>
                      <Td className="whitespace-nowrap">
                        <StatusLabel status={states.failed} />
                      </Td>
                      <Td>{row.nodes.join(", ")}</Td>
                      <Td className="text-secondary">
                        Failed to start {row.count} times, last at {clockTime(row.last)}
                      </Td>
                      <Td className="whitespace-nowrap text-secondary">Never</Td>
                    </Tr>
                  ) : (
                    <Tr key={row.server.id}>
                      <Td className="whitespace-nowrap">
                        <StatusLabel status={states[row.server.state]} />
                      </Td>
                      <Td>{row.server.node}</Td>
                      <Td className="text-secondary">{causes[row.server.cause]}</Td>
                      <Td className="whitespace-nowrap text-secondary">
                        <RelativeTime at={row.server.running_at} />
                      </Td>
                    </Tr>
                  ),
                )}
              </tbody>
            </Table>
          )}
        </Panel>
      </div>
    </>
  );
}
