import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type SubmitEvent, useState } from "react";

import { client, type Schemas, unwrap } from "../../api/client";
import { StatusBadge } from "../../components/Badge";
import { Button } from "../../components/Button";
import { SelectField } from "../../components/Field";
import { Details, Section, Table, Td, Th } from "../../components/Layout";
import { EmptyState, ErrorState, InlineError, Loading } from "../../components/States";
import { useToast } from "../../components/Toast";
import { absoluteTime, bytes, relativeTime } from "../../lib/format";
import type { Status } from "../../lib/status";
import { keys, poll, usePaged } from "../../lib/queries";

function When({ at }: { at: string | null | undefined }) {
  if (!at) return <span className="text-muted">Never</span>;
  return (
    <time dateTime={at} title={absoluteTime(at)}>
      {relativeTime(at)}
    </time>
  );
}

const states: Record<Schemas["DatabaseServer"]["state"], Status> = {
  starting: { label: "Starting", tone: "info" },
  running: { label: "Running", tone: "success" },
  stopping: { label: "Stopping", tone: "warning" },
  fenced: { label: "Fenced", tone: "neutral", detail: "Replaced; apps cannot reach it." },
  removed: { label: "Removed", tone: "neutral" },
  failed: { label: "Failed", tone: "danger" },
};

/** The app database server: archiving, backups, generations, planned failover. */
export function AdminDatabase() {
  const queryClient = useQueryClient();
  const notify = useToast();
  const [target, setTarget] = useState("");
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
      notify(`Moving the server to ${target}. App databases are unavailable until it runs there.`);
    },
  });

  if (status.isPending) return <Loading label="Loading the database server" />;
  if (status.isError) return <ErrorState error={status.error} onRetry={() => void status.refetch()} />;
  const s = status.data;
  if (!s.enabled) {
    return (
      <EmptyState title="App databases are not set up on this installation">
        Set NOOK_APPDB_IMAGE to enable them.
      </EmptyState>
    );
  }
  const current = s.current;
  const candidates = nodes.items.filter(
    (n) => n.status === "ready" && !n.draining && n.name !== current?.node && !n.database_unavailable_reason,
  );
  const submit = (e: SubmitEvent) => {
    e.preventDefault();
    if (target) failover.mutate();
  };
  return (
    <div className="space-y-6">
      <Section
        title={
          <span className="flex items-center gap-2">
            Current server
            {current ? <StatusBadge status={states[current.state]} /> : null}
          </span>
        }
        description={`${s.databases} databases. Backups go to ${s.storage}.`}
      >
        {current ? (
          <Details
            items={[
              ["Node", current.node],
              ["Generation", `${current.generation} (${current.cause})`],
              [
                "Address",
                current.address && current.port ? (
                  <code key="a" className="text-xs">{`${current.address}:${current.port}`}</code>
                ) : null,
              ],
              ["Size", bytes(current.size_bytes)],
              ["Connections", String(current.connections)],
              ["Last WAL archived", <When key="w" at={current.last_archived_at} />],
              ["Archive failures", String(current.archive_failures)],
              ["Last base backup", <When key="b" at={current.last_backup_at} />],
              [
                "Backups",
                `every ${s.backup_interval}, kept ${s.retention}; at most ${s.archive_timeout} of writes unarchived`,
              ],
            ]}
          />
        ) : (
          <p className="text-muted">No server runs yet; it starts with the first app database.</p>
        )}
        {current?.last_error ? <p className="mt-4 text-sm text-danger">{current.last_error}</p> : null}
        {current?.last_backup_error ? (
          <p className="mt-2 text-sm text-danger">Backup: {current.last_backup_error}</p>
        ) : null}
      </Section>

      {current?.state === "running" ? (
        <Section
          title="Planned failover"
          description="Stops the server cleanly, archives the last WAL and restores it on the chosen node: nothing is lost, but app databases are unavailable for the move."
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
          <div className="mt-3">
            <InlineError error={failover.error} />
          </div>
        </Section>
      ) : null}

      <Table label="Server generations">
        <thead>
          <tr>
            <Th>Generation</Th>
            <Th>State</Th>
            <Th>Node</Th>
            <Th>Cause</Th>
            <Th>Running since</Th>
          </tr>
        </thead>
        <tbody>
          {s.servers.map((g) => (
            <tr key={g.id}>
              <Td>{g.generation}</Td>
              <Td>
                <StatusBadge status={states[g.state]} />
              </Td>
              <Td>{g.node}</Td>
              <Td className="text-muted">{g.cause}</Td>
              <Td className="text-muted">
                <When at={g.running_at} />
              </Td>
            </tr>
          ))}
        </tbody>
      </Table>
    </div>
  );
}
