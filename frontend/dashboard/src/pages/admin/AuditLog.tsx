import {
  Button,
  EmptyState,
  ErrorState,
  LoadMore,
  PageHeader,
  Panel,
  RelativeTime,
  SkeletonTable,
  Table,
  Td,
  Th,
  Tr,
  absoluteTime,
} from "@nook/ui";
import { useSearchParams } from "react-router";

import { client, unwrap } from "../../api/client";
import { auditWorkspaces } from "../../lib/adminPages";
import {
  type AuditEntry,
  type AuditFilters,
  actionLabel,
  auditQuery,
  entryApp,
  entryDetails,
  filterNames,
} from "../../lib/audit";
import { keys, usePaged, useWorkspaces } from "../../lib/queries";
import { useSession } from "../../lib/session";
import { AuditFilterBar } from "./AuditFilters";

function readFilters(params: URLSearchParams): AuditFilters {
  return {
    workspace: params.get("workspace") ?? "",
    actor: params.get("actor") ?? "",
    action: params.get("action") ?? "",
    app: params.get("app") ?? "",
    from: params.get("from") ?? "",
    to: params.get("to") ?? "",
  };
}

/**
 * The audit log, read-only and newest first. Instance administrators see
 * the whole installation (or one workspace); workspace admins and owners
 * see one of their workspaces. The filters live in the address, so a view
 * can be shared with another admin.
 */
export function AuditLog() {
  const me = useSession();
  const instance = me.user.is_instance_admin;
  const workspaces = useWorkspaces();
  const mine = auditWorkspaces(workspaces.items);
  // Instance administrators pick from every workspace (suggestions only:
  // any slug can be typed).
  const every = usePaged<{ slug: string; name: string }>(
    keys.usage,
    (cursor) => unwrap(client.GET("/api/v1/admin/workspaces", { params: { query: { limit: 100, cursor } } })),
    { enabled: instance },
  );
  const [params, setParams] = useSearchParams();
  const filters = readFilters(params);
  // Workspace admins always read one workspace: the one asked for, if they
  // administer it, else their first.
  const scope = instance
    ? filters.workspace
    : (mine.find((w) => w.slug === filters.workspace)?.slug ?? mine[0]?.slug ?? "");
  const query = auditQuery(filters);
  const entries = usePaged<AuditEntry>(
    keys.audit(instance ? `all:${scope}` : `ws:${scope}`, query),
    (cursor) =>
      instance
        ? unwrap(
            client.GET("/api/v1/admin/audit", {
              params: { query: { limit: 50, cursor, ...query, ...(scope ? { workspace: scope } : {}) } },
            }),
          )
        : unwrap(
            client.GET("/api/v1/workspaces/{slug}/audit", {
              params: { path: { slug: scope }, query: { limit: 50, cursor, ...query } },
            }),
          ),
    { enabled: instance || scope !== "" },
  );

  const set = (changes: Partial<AuditFilters>) => {
    const next = { ...filters, ...changes };
    const out = new URLSearchParams();
    for (const name of filterNames) if (next[name]) out.set(name, next[name]);
    setParams(out, { replace: true });
  };
  const filtered = filterNames.some((n) => n !== "workspace" && filters[n] !== "");
  const allWorkspaces = instance && scope === "";

  const header = (
    <PageHeader
      title="Audit log"
      description={
        instance
          ? "Every security-relevant change on this installation, newest first. Entries are written together with the change and cannot be edited or removed."
          : "Every security-relevant change in your workspace, newest first. Entries are written together with the change and cannot be edited or removed."
      }
    />
  );

  return (
    <>
      {header}
      <AuditFilterBar
        filters={filters}
        scope={scope}
        instance={instance}
        workspaces={instance ? every.items : mine}
        onChange={set}
      />
      {entries.isPending && (instance || scope !== "" || workspaces.isPending) ? (
        <SkeletonTable label="Loading the audit log" columns={5} rows={6} />
      ) : entries.isError ? (
        <ErrorState error={entries.error} onRetry={() => void entries.refetch()} />
      ) : entries.items.length === 0 ? (
        <EmptyState
          art="logs"
          title={filtered ? "Nothing matches these filters" : "No entries yet"}
          action={
            filtered ? (
              <Button
                onClick={() => {
                  set({ actor: "", action: "", app: "", from: "", to: "" });
                }}
              >
                Clear the filters
              </Button>
            ) : undefined
          }
        >
          {filtered ? (
            <p>Try a wider date range, or another person, action or app.</p>
          ) : (
            <p>Deployments, access changes, secrets and members appear here as they happen.</p>
          )}
        </EmptyState>
      ) : (
        <Panel flush>
          <Table flush label="Audit log">
            <thead>
              <tr>
                <Th>When</Th>
                <Th>Person</Th>
                <Th>Action</Th>
                <Th>App</Th>
                {allWorkspaces ? <Th>Workspace</Th> : null}
                <Th>Details</Th>
                {instance ? <Th>Address</Th> : null}
              </tr>
            </thead>
            <tbody>
              {entries.items.map((e) => (
                <Row key={e.id} entry={e} showWorkspace={allWorkspaces} showAddress={instance} />
              ))}
            </tbody>
          </Table>
          <div className="px-5 pb-4 empty:hidden">
            <LoadMore query={entries} />
          </div>
        </Panel>
      )}
    </>
  );
}

function Row({
  entry: e,
  showWorkspace,
  showAddress,
}: {
  entry: AuditEntry;
  showWorkspace: boolean;
  showAddress: boolean;
}) {
  const details = entryDetails(e);
  const app = entryApp(e);
  return (
    <Tr>
      <Td className="whitespace-nowrap text-secondary">
        <div>
          <RelativeTime at={e.created_at} />
          <div className="mt-0.5 text-xs text-muted">{absoluteTime(e.created_at)}</div>
        </div>
      </Td>
      <Td>
        {e.actor ? (
          <div className="break-words">
            <div className="font-medium">{e.actor.name || e.actor.email}</div>
            {e.actor.name ? <div className="mt-0.5 text-sm text-muted">{e.actor.email}</div> : null}
          </div>
        ) : (
          <span className="text-secondary">Nook</span>
        )}
      </Td>
      <Td>
        <div>
          <div>{actionLabel(e.action)}</div>
          <div className="mt-0.5 font-mono text-xs text-muted">{e.action}</div>
        </div>
      </Td>
      <Td className="whitespace-nowrap">{app ? <span className="font-mono text-sm">{app}</span> : null}</Td>
      {showWorkspace ? (
        <Td className="whitespace-nowrap text-secondary">
          {e.workspace ?? <span className="text-muted">Installation</span>}
        </Td>
      ) : null}
      <Td className="text-secondary break-words">{details}</Td>
      {showAddress ? <Td className="whitespace-nowrap font-mono text-sm text-secondary">{e.ip}</Td> : null}
    </Tr>
  );
}
