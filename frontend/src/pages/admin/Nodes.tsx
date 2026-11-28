import { useMutation, useQueryClient } from "@tanstack/react-query";
import { type SubmitEvent, useState } from "react";

import { client, type Schemas, unwrap } from "../../api/client";
import { StatusBadge, Tag } from "../../components/Badge";
import { Button } from "../../components/Button";
import { ConfirmDialog, Dialog } from "../../components/Dialog";
import { Table, Td, Th } from "../../components/Layout";
import { LoadMore } from "../../components/LoadMore";
import { EmptyState, ErrorState, InlineError, Loading } from "../../components/States";
import { useToast } from "../../components/Toast";
import { absoluteTime, bytes, relativeTime } from "../../lib/format";
import { keys, poll, usePaged } from "../../lib/queries";
import { nodeStatus } from "../../lib/status";

/** Parses "key=value" lines into labels. */
export function parseLabels(text: string): { labels: Record<string, string>; error: string } {
  const labels: Record<string, string> = {};
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (!line) continue;
    const eq = line.indexOf("=");
    if (eq < 1) return { labels, error: `"${line}" is not key=value.` };
    labels[line.slice(0, eq).trim()] = line.slice(eq + 1).trim();
  }
  return { labels, error: "" };
}

function LabelsDialog({ node, onClose }: { node: Schemas["Node"]; onClose: () => void }) {
  const queryClient = useQueryClient();
  const notify = useToast();
  const [text, setText] = useState(
    Object.entries(node.labels)
      .map(([k, v]) => `${k}=${v}`)
      .join("\n"),
  );
  const parsed = parseLabels(text);
  const save = useMutation({
    mutationFn: () =>
      unwrap(
        client.PUT("/api/v1/nodes/{node}/labels", {
          params: { path: { node: node.name } },
          body: { labels: parsed.labels },
        }),
      ),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: keys.nodes });
      notify(`Labels of ${node.name} saved.`);
      onClose();
    },
  });
  const submit = (e: SubmitEvent) => {
    e.preventDefault();
    if (!parsed.error) save.mutate();
  };
  return (
    <Dialog
      title={`Labels of ${node.name}`}
      description="One key=value per line. nook.database=true prefers the node for the app database server."
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button
            type="submit"
            form="labels-form"
            variant="primary"
            loading={save.isPending}
            disabled={parsed.error !== ""}
          >
            Save labels
          </Button>
        </>
      }
    >
      <form id="labels-form" onSubmit={submit} className="space-y-2">
        <label htmlFor="labels-text" className="block text-sm font-medium">
          Labels
        </label>
        <textarea
          id="labels-text"
          value={text}
          onChange={(e) => {
            setText(e.target.value);
          }}
          rows={5}
          spellCheck={false}
          aria-invalid={parsed.error ? true : undefined}
          className="w-full rounded-md border border-line-strong bg-surface p-2.5 font-mono text-xs"
        />
        {parsed.error ? <p className="text-xs text-danger">{parsed.error}</p> : null}
        <InlineError error={save.error} />
      </form>
    </Dialog>
  );
}

/** Worker nodes: health, capacity, builds; drain, labels and removal. */
export function Nodes() {
  const queryClient = useQueryClient();
  const notify = useToast();
  const [labeling, setLabeling] = useState<Schemas["Node"] | null>(null);
  const [removing, setRemoving] = useState<Schemas["Node"] | null>(null);
  const [draining, setDraining] = useState<Schemas["Node"] | null>(null);
  const nodes = usePaged<Schemas["Node"]>(
    keys.nodes,
    (cursor) => unwrap(client.GET("/api/v1/nodes", { params: { query: { limit: 100, cursor } } })),
    { refetchInterval: poll.steady },
  );
  const undrain = useMutation({
    mutationFn: (name: string) =>
      unwrap(client.POST("/api/v1/nodes/{node}/undrain", { params: { path: { node: name } } })),
    onSuccess: async (n) => {
      await queryClient.invalidateQueries({ queryKey: keys.nodes });
      notify(`${n.name} takes new work again.`);
    },
  });
  const drain = async (n: Schemas["Node"]) => {
    await unwrap(client.POST("/api/v1/nodes/{node}/drain", { params: { path: { node: n.name } } }));
    await queryClient.invalidateQueries({ queryKey: keys.nodes });
    notify(`Draining ${n.name}: its apps move to other nodes.`);
  };
  const remove = async (n: Schemas["Node"]) => {
    await unwrap(client.DELETE("/api/v1/nodes/{node}", { params: { path: { node: n.name } } }));
    await queryClient.invalidateQueries({ queryKey: keys.nodes });
    notify(`Removed ${n.name}.`);
  };

  if (nodes.isPending) return <Loading label="Loading nodes" />;
  if (nodes.isError) return <ErrorState error={nodes.error} onRetry={() => void nodes.refetch()} />;
  if (nodes.items.length === 0) {
    return (
      <EmptyState title="No worker nodes">
        <p>Create a join token, then run its command on a machine with Docker.</p>
      </EmptyState>
    );
  }
  return (
    <>
      <InlineError error={undrain.error} />
      <Table label="Nodes">
        <thead>
          <tr>
            <Th>Node</Th>
            <Th>Status</Th>
            <Th>Resources</Th>
            <Th>Builds</Th>
            <Th>Labels</Th>
            <Th>Last heartbeat</Th>
            <Th>
              <span className="sr-only">Actions</span>
            </Th>
          </tr>
        </thead>
        <tbody>
          {nodes.items.map((n) => {
            const hb = n.heartbeat;
            return (
              <tr key={n.id}>
                <Td>
                  <div className="font-medium">{n.name}</div>
                  <div className="text-xs text-muted">
                    {n.advertise_address ?? n.addresses[0] ?? n.hostname} - {n.os}/{n.arch} - agent{" "}
                    {n.agent_version}
                  </div>
                </Td>
                <Td>
                  <StatusBadge
                    status={
                      n.draining && n.status === "ready" ? nodeStatus("draining") : nodeStatus(n.status)
                    }
                  />
                </Td>
                <Td className="text-xs whitespace-nowrap">
                  <div>
                    {n.cpu_count} CPU{hb ? `, load ${hb.cpu_load_1m.toFixed(2)}` : ""}
                  </div>
                  <div className="text-muted">
                    {hb ? `${bytes(hb.memory_available_bytes)} free of ` : ""}
                    {bytes(n.memory_total_bytes)} memory
                  </div>
                  <div className="text-muted">
                    {hb ? `${bytes(hb.disk_free_bytes)} free of ` : ""}
                    {bytes(n.disk_total_bytes)} disk
                  </div>
                </Td>
                <Td className="max-w-64 text-xs">
                  {n.builds_unavailable_reason ? (
                    <span className="text-warning" title={n.builds_unavailable_reason}>
                      Unavailable: <span className="line-clamp-2">{n.builds_unavailable_reason}</span>
                    </span>
                  ) : (
                    <span>{n.build_slots ?? 0} slots</span>
                  )}
                </Td>
                <Td>
                  <div className="flex max-w-56 flex-wrap gap-1">
                    {Object.entries(n.labels).map(([k, v]) => (
                      <Tag key={k}>
                        {k}={v}
                      </Tag>
                    ))}
                  </div>
                </Td>
                <Td className="whitespace-nowrap text-muted">
                  {n.last_heartbeat_at ? (
                    <time dateTime={n.last_heartbeat_at} title={absoluteTime(n.last_heartbeat_at)}>
                      {relativeTime(n.last_heartbeat_at)}
                    </time>
                  ) : (
                    "Never"
                  )}
                </Td>
                <Td className="text-right whitespace-nowrap">
                  <Button
                    aria-label={`Labels of ${n.name}`}
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setLabeling(n);
                    }}
                  >
                    Labels
                  </Button>
                  {n.draining ? (
                    <Button
                      aria-label={`Undrain ${n.name}`}
                      size="sm"
                      variant="ghost"
                      loading={undrain.isPending && undrain.variables === n.name}
                      onClick={() => {
                        undrain.mutate(n.name);
                      }}
                    >
                      Undrain
                    </Button>
                  ) : (
                    <Button
                      aria-label={`Drain ${n.name}`}
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        setDraining(n);
                      }}
                    >
                      Drain
                    </Button>
                  )}
                  <Button
                    aria-label={`Remove ${n.name}`}
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setRemoving(n);
                    }}
                  >
                    Remove
                  </Button>
                </Td>
              </tr>
            );
          })}
        </tbody>
      </Table>
      <LoadMore query={nodes} />
      {labeling ? (
        <LabelsDialog
          node={labeling}
          onClose={() => {
            setLabeling(null);
          }}
        />
      ) : null}
      {draining ? (
        <ConfirmDialog
          title={`Drain ${draining.name}?`}
          confirmLabel="Drain node"
          tone="primary"
          onConfirm={() => drain(draining)}
          onClose={() => {
            setDraining(null);
          }}
        >
          New work avoids it, and its apps move to other nodes before their instances here stop. Move the app
          database server first if it runs here.
        </ConfirmDialog>
      ) : null}
      {removing ? (
        <ConfirmDialog
          title={`Remove ${removing.name}?`}
          confirmLabel="Remove node"
          confirmText={removing.name}
          onConfirm={() => remove(removing)}
          onClose={() => {
            setRemoving(null);
          }}
        >
          Its certificate is revoked and its connection closed. Its apps fail over to other nodes. To use the
          machine again, join it with a new token.
        </ConfirmDialog>
      ) : null}
    </>
  );
}
