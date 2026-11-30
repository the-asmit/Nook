import {
  Table,
  Presence,
  Button,
  buttonClass,
  bytes,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  Icon,
  InlineError,
  LoadMore,
  PageHeader,
  Panel,
  Plus,
  RelativeTime,
  SkeletonTable,
  StatusLabel,
  Tag,
  Td,
  Th,
  Tr,
  useToast,
} from "@nook/ui";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { type ReactNode, useState } from "react";
import { Link } from "react-router";

import { client, type Schemas, unwrap } from "../../api/client";
import { keys, poll, usePaged } from "../../lib/queries";
import { nodeStatus } from "../../lib/status";
import { LabelsDialog } from "./NodeLabels";

/** Used against total, as "3.1 GB free of 7.6 GB". */
function Capacity({ free, total, what }: { free: number | undefined; total: number; what: string }) {
  return (
    <div className="text-secondary">
      {free !== undefined ? `${bytes(free)} free of ` : ""}
      {bytes(total)} {what}
    </div>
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
      notify(`${n.name} takes new work again`);
    },
  });
  const drain = async (n: Schemas["Node"]) => {
    await unwrap(client.POST("/api/v1/nodes/{node}/drain", { params: { path: { node: n.name } } }));
    await queryClient.invalidateQueries({ queryKey: keys.nodes });
    notify(`Draining ${n.name}: its apps move to other nodes`);
  };
  const remove = async (n: Schemas["Node"]) => {
    await unwrap(client.DELETE("/api/v1/nodes/{node}", { params: { path: { node: n.name } } }));
    await queryClient.invalidateQueries({ queryKey: keys.nodes });
    notify(`Removed ${n.name}`);
  };

  let content: ReactNode;
  if (nodes.isPending) content = <SkeletonTable label="Loading nodes" columns={6} rows={2} />;
  else if (nodes.isError) content = <ErrorState error={nodes.error} onRetry={() => void nodes.refetch()} />;
  else if (nodes.items.length === 0) {
    content = (
      <EmptyState
        title="No worker nodes yet"
        action={
          <Link to="/admin/join-tokens" className={buttonClass("primary")}>
            Create a join token
          </Link>
        }
      >
        <p>
          Nodes build and run the apps. Create a join token, then run the command it prints on a Linux machine
          with Docker.
        </p>
      </EmptyState>
    );
  } else {
    content = (
      <Panel flush>
        <div className="px-5 empty:hidden">
          <InlineError error={undrain.error} />
        </div>
        <Table flush label="Nodes">
          <thead>
            <tr>
              <Th>Node</Th>
              <Th>Status</Th>
              <Th>Capacity</Th>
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
                <Tr key={n.id}>
                  <Td className="py-3">
                    <div className="font-medium">{n.name}</div>
                    <div className="mt-0.5 font-mono text-xs text-muted">
                      {n.advertise_address ?? n.addresses[0] ?? n.hostname}
                    </div>
                    <div className="text-xs text-muted">
                      {n.os}/{n.arch}, agent {n.agent_version}
                    </div>
                  </Td>
                  <Td className="whitespace-nowrap">
                    <StatusLabel
                      status={
                        n.draining && n.status === "ready" ? nodeStatus("draining") : nodeStatus(n.status)
                      }
                    />
                  </Td>
                  <Td className="py-3 whitespace-nowrap">
                    <div>
                      {n.cpu_count} CPU{hb ? `, load ${hb.cpu_load_1m.toFixed(2)}` : ""}
                    </div>
                    <Capacity free={hb?.memory_available_bytes} total={n.memory_total_bytes} what="memory" />
                    <Capacity free={hb?.disk_free_bytes} total={n.disk_total_bytes} what="disk" />
                  </Td>
                  <Td className="max-w-64 whitespace-nowrap">
                    {n.builds_unavailable_reason ? (
                      <StatusLabel
                        status={{ label: "Unavailable", tone: "warn", detail: n.builds_unavailable_reason }}
                      />
                    ) : (
                      <span>
                        {n.build_slots ?? 0} {n.build_slots === 1 ? "slot" : "slots"}
                      </span>
                    )}
                    {n.builds_unavailable_reason ? (
                      <p
                        className="mt-0.5 line-clamp-2 text-xs whitespace-normal text-muted"
                        title={n.builds_unavailable_reason}
                      >
                        {n.builds_unavailable_reason}
                      </p>
                    ) : null}
                  </Td>
                  <Td>
                    <div className="flex max-w-56 flex-wrap gap-1">
                      {Object.entries(n.labels).map(([k, v]) => (
                        <Tag key={k} mono>
                          {k}={v}
                        </Tag>
                      ))}
                    </div>
                  </Td>
                  <Td className="whitespace-nowrap text-secondary">
                    <RelativeTime at={n.last_heartbeat_at} />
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
                </Tr>
              );
            })}
          </tbody>
        </Table>
        <div className="px-5 pb-4 empty:hidden">
          <LoadMore query={nodes} />
        </div>
      </Panel>
    );
  }

  return (
    <>
      <PageHeader
        title="Nodes"
        description="The machines that build and run apps, each running the Nook agent"
        actions={
          <Link to="/admin/join-tokens" className={buttonClass("primary")}>
            <Icon icon={Plus} />
            Add a node
          </Link>
        }
      />
      {content}
      <Presence>
        {labeling ? (
          <LabelsDialog
            node={labeling}
            onClose={() => {
              setLabeling(null);
            }}
          />
        ) : null}
      </Presence>
      <Presence>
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
            New work avoids it, and its apps move to other nodes before their instances here stop. Move the
            app database server first if it runs here.
          </ConfirmDialog>
        ) : null}
      </Presence>
      <Presence>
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
            Its certificate is revoked and its connection closed. Its apps fail over to other nodes. To use
            the machine again, join it with a new token.
          </ConfirmDialog>
        ) : null}
      </Presence>
    </>
  );
}
