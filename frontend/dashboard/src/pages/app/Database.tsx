import {
  Presence,
  Button,
  bytes,
  CommandBlock,
  ConfirmDialog,
  Details,
  EmptyState,
  ErrorState,
  InlineError,
  Panel,
  RelativeTime,
  RoleNotice,
  SkeletonPanel,
  StatusLabel,
  useToast,
} from "@nook/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { BackupHelp } from "../../components/help";
import { ApiError, client, unwrap } from "../../api/client";
import { keys, poll } from "../../lib/queries";
import { can } from "../../lib/roles";
import { useAppContext } from "./AppLayout";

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
      notify("Creating the database. The app is redeployed with DATABASE_URL when it is ready");
    },
  });
  const rotate = async () => {
    const data = await unwrap(
      client.POST("/api/v1/workspaces/{slug}/apps/{app}/database/rotate-password", { params: { path } }),
    );
    queryClient.setQueryData(keys.database(ws, slug), data);
    await queryClient.invalidateQueries({ queryKey: keys.deployments(ws, slug) });
    notify("Password rotated. The app is redeployed with the new DATABASE_URL");
  };

  if (db.isPending) return <SkeletonPanel label="Loading the database" />;
  if (db.isError) {
    const err = db.error;
    if (err instanceof ApiError && err.code === "databases_not_configured") {
      return (
        <EmptyState title="App databases are not set up on this installation">
          <p>{err.message}</p>
          <p>An instance admin enables them on the App database server page.</p>
        </EmptyState>
      );
    }
    if (err instanceof ApiError && err.status === 404) {
      return (
        <EmptyState title="This app has no database yet">
          <p>
            Give it its own PostgreSQL database. Nook sets DATABASE_URL for the app, redeploys it and backs
            the database up continuously.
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
      <Panel
        help={<BackupHelp />}
        title={
          <span className="flex items-center gap-2">
            <span className="font-mono">{d.name}</span>
            <StatusLabel
              status={
                d.state !== "ready"
                  ? { label: d.state === "creating" ? "Creating" : "Deleting", tone: "busy" }
                  : d.available
                    ? { label: "Available", tone: "ok" }
                    : { label: "Unavailable", tone: "bad", detail: "The database server is not running" }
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
            ["Created", <RelativeTime key="c" at={d.created_at} />],
            ["Password rotated", <RelativeTime key="p" at={d.password_rotated_at} />],
            ["Server", server?.node ? `${server.node}, generation ${server.generation ?? 1}` : null],
            ["Last WAL archived", <RelativeTime key="w" at={server?.last_archived_at} />],
            ["Last base backup", <RelativeTime key="b" at={server?.last_backup_at} />],
            [
              "Archive failures",
              server?.archive_failures !== undefined ? String(server.archive_failures) : null,
            ],
          ]}
        />
        {d.last_error ? (
          <p
            role="alert"
            className="mt-5 rounded-md border border-bad/30 bg-bad-surface px-3 py-2 text-sm text-fg"
          >
            {d.last_error}
          </p>
        ) : null}
        {!allowed.allowed ? (
          <div className="mt-4">
            <RoleNotice>{allowed.reason}</RoleNotice>
          </div>
        ) : null}
      </Panel>
      <Panel
        title="Export"
        description="A dump holds all the data, so it is made with the CLI and never passes through the browser"
      >
        <CommandBlock command={`nook db dump ${slug} --workspace ${ws} --file ${slug}.sql`} />
      </Panel>
      <Presence>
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
      </Presence>
    </div>
  );
}
