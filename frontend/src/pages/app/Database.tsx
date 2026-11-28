import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { ApiError, client, unwrap } from "../../api/client";
import { StatusBadge } from "../../components/Badge";
import { Button } from "../../components/Button";
import { CommandBlock } from "../../components/Copy";
import { ConfirmDialog } from "../../components/Dialog";
import { Details, RoleNotice, Section } from "../../components/Layout";
import { EmptyState, ErrorState, InlineError, Loading } from "../../components/States";
import { useToast } from "../../components/Toast";
import { absoluteTime, bytes, relativeTime } from "../../lib/format";
import { keys, poll } from "../../lib/queries";
import { can } from "../../lib/roles";
import { useAppContext } from "./AppLayout";

function When({ at }: { at: string | null | undefined }) {
  if (!at) return <span className="text-muted">Never</span>;
  return (
    <time dateTime={at} title={absoluteTime(at)}>
      {relativeTime(at)}
    </time>
  );
}

/** The app's PostgreSQL database: create, state, backups, password rotation. */
export function Database() {
  const { ws, slug, role } = useAppContext();
  const queryClient = useQueryClient();
  const notify = useToast();
  const allowed = can(role, "manageDatabase");
  const [rotating, setRotating] = useState(false);
  const path = { slug: ws, app: slug };

  const db = useQuery({
    queryKey: keys.database(ws, slug),
    queryFn: () => unwrap(client.GET("/api/v1/workspaces/{slug}/apps/{app}/database", { params: { path } })),
    refetchInterval: (q) => (q.state.data?.state === "creating" ? poll.changing : poll.steady),
  });
  const create = useMutation({
    mutationFn: () =>
      unwrap(client.POST("/api/v1/workspaces/{slug}/apps/{app}/database", { params: { path } })),
    onSuccess: (data) => {
      queryClient.setQueryData(keys.database(ws, slug), data);
      notify("Creating the database. The app is redeployed with DATABASE_URL when it is ready.");
    },
  });
  const rotate = async () => {
    const data = await unwrap(
      client.POST("/api/v1/workspaces/{slug}/apps/{app}/database/rotate-password", { params: { path } }),
    );
    queryClient.setQueryData(keys.database(ws, slug), data);
    await queryClient.invalidateQueries({ queryKey: keys.deployments(ws, slug) });
    notify("Password rotated. The app is redeployed with the new DATABASE_URL.");
  };

  if (db.isPending) return <Loading label="Loading the database" />;
  if (db.isError) {
    const err = db.error;
    if (err instanceof ApiError && err.code === "databases_not_configured") {
      return <EmptyState title="App databases are not set up on this installation">{err.message}</EmptyState>;
    }
    if (err instanceof ApiError && err.status === 404) {
      return (
        <EmptyState title="No database">
          <p>
            Give the app its own PostgreSQL database. Nook sets DATABASE_URL and backs it up continuously.
          </p>
          {allowed.allowed ? (
            <Button
              variant="primary"
              loading={create.isPending}
              onClick={() => {
                create.mutate();
              }}
            >
              Create database
            </Button>
          ) : (
            <div className="flex justify-center">
              <RoleNotice>{allowed.reason}</RoleNotice>
            </div>
          )}
          <InlineError error={create.error} />
        </EmptyState>
      );
    }
    return <ErrorState error={err} onRetry={() => void db.refetch()} />;
  }
  const d = db.data;
  const server = d.server;
  return (
    <div className="space-y-6">
      <Section
        title={
          <span className="flex items-center gap-2">
            <code>{d.name}</code>
            <StatusBadge
              status={
                d.state !== "ready"
                  ? { label: d.state === "creating" ? "Creating" : "Deleting", tone: "info" }
                  : d.available
                    ? { label: "Available", tone: "success" }
                    : { label: "Unavailable", tone: "danger", detail: "The database server is not running." }
              }
            />
          </span>
        }
        actions={
          allowed.allowed && d.state === "ready" ? (
            <Button
              onClick={() => {
                setRotating(true);
              }}
            >
              Rotate password
            </Button>
          ) : null
        }
      >
        <Details
          items={[
            ["Size", bytes(d.size_bytes)],
            ["Connections", `${d.connections} of ${d.connection_limit}`],
            ["Created", <When key="c" at={d.created_at} />],
            ["Password rotated", <When key="p" at={d.password_rotated_at} />],
            ["Server", server?.node ? `${server.node}, generation ${server.generation ?? 1}` : null],
            ["Last WAL archived", <When key="w" at={server?.last_archived_at} />],
            ["Last base backup", <When key="b" at={server?.last_backup_at} />],
            [
              "Archive failures",
              server?.archive_failures !== undefined ? String(server.archive_failures) : null,
            ],
          ]}
        />
        {d.last_error ? <p className="mt-4 text-sm text-danger">{d.last_error}</p> : null}
        {!allowed.allowed ? (
          <div className="mt-4">
            <RoleNotice>{allowed.reason}</RoleNotice>
          </div>
        ) : null}
      </Section>
      <Section
        title="Export"
        description="Dumps contain all data, so they are made with the CLI and never pass through the browser."
      >
        <CommandBlock command={`nook db dump ${slug} --workspace ${ws} --file ${slug}.sql`} />
      </Section>
      {rotating ? (
        <ConfirmDialog
          title="Rotate the database password?"
          confirmLabel="Rotate password"
          tone="primary"
          onConfirm={rotate}
          onClose={() => {
            setRotating(false);
          }}
        >
          The old password stops working at once and the app is redeployed with the new DATABASE_URL.
        </ConfirmDialog>
      ) : null}
    </div>
  );
}
