import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { client, type Schemas, unwrap } from "../../api/client";
import { StatusBadge, Tag } from "../../components/Badge";
import { Button } from "../../components/Button";
import { ConfirmDialog } from "../../components/Dialog";
import { Table, Td, Th } from "../../components/Layout";
import { LoadMore } from "../../components/LoadMore";
import { ErrorState, Loading } from "../../components/States";
import { useToast } from "../../components/Toast";
import { absoluteTime, relativeTime } from "../../lib/format";
import { keys, usePaged } from "../../lib/queries";
import { useSession } from "../../lib/session";

/** Every user of the installation; disabling and enabling accounts. */
export function Users() {
  const me = useSession();
  const queryClient = useQueryClient();
  const notify = useToast();
  const [changing, setChanging] = useState<Schemas["AdminUser"] | null>(null);
  const users = usePaged<Schemas["AdminUser"]>(keys.users, (cursor) =>
    unwrap(client.GET("/api/v1/admin/users", { params: { query: { limit: 100, cursor } } })),
  );
  const setDisabled = async (u: Schemas["AdminUser"], disabled: boolean) => {
    await unwrap(
      client.PATCH("/api/v1/admin/users/{user_id}", {
        params: { path: { user_id: u.id } },
        body: { disabled },
      }),
    );
    await queryClient.invalidateQueries({ queryKey: keys.users });
    notify(disabled ? `Disabled ${u.email}.` : `Enabled ${u.email}.`);
  };
  if (users.isPending) return <Loading label="Loading users" />;
  if (users.isError) return <ErrorState error={users.error} onRetry={() => void users.refetch()} />;
  return (
    <>
      <Table label="Users">
        <thead>
          <tr>
            <Th>User</Th>
            <Th>Status</Th>
            <Th>Last sign-in</Th>
            <Th>Joined</Th>
            <Th>
              <span className="sr-only">Actions</span>
            </Th>
          </tr>
        </thead>
        <tbody>
          {users.items.map((u) => (
            <tr key={u.id}>
              <Td>
                <div className="flex items-center gap-2 font-medium">
                  {u.name || u.email}
                  {u.is_instance_admin ? <Tag tone="info">admin</Tag> : null}
                </div>
                {u.name ? <div className="text-xs text-muted">{u.email}</div> : null}
              </Td>
              <Td>
                <StatusBadge
                  status={
                    u.disabled_at
                      ? { label: "Disabled", tone: "danger" }
                      : { label: "Active", tone: "success" }
                  }
                />
              </Td>
              <Td className="text-muted">
                {u.last_login_at ? (
                  <time dateTime={u.last_login_at} title={absoluteTime(u.last_login_at)}>
                    {relativeTime(u.last_login_at)}
                  </time>
                ) : (
                  "Never"
                )}
              </Td>
              <Td className="text-muted">
                <time dateTime={u.created_at} title={absoluteTime(u.created_at)}>
                  {relativeTime(u.created_at)}
                </time>
              </Td>
              <Td className="text-right">
                {u.id === me.user.id ? (
                  <span className="text-xs text-muted">You</span>
                ) : (
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label={`${u.disabled_at ? "Enable" : "Disable"} ${u.email}`}
                    onClick={() => {
                      setChanging(u);
                    }}
                  >
                    {u.disabled_at ? "Enable" : "Disable"}
                  </Button>
                )}
              </Td>
            </tr>
          ))}
        </tbody>
      </Table>
      <LoadMore query={users} />
      {changing ? (
        <ConfirmDialog
          title={changing.disabled_at ? `Enable ${changing.email}?` : `Disable ${changing.email}?`}
          confirmLabel={changing.disabled_at ? "Enable user" : "Disable user"}
          tone={changing.disabled_at ? "primary" : "danger"}
          onConfirm={() => setDisabled(changing, changing.disabled_at === null)}
          onClose={() => {
            setChanging(null);
          }}
        >
          {changing.disabled_at
            ? "They can sign in again; their old sessions and tokens stay revoked."
            : "Their sessions and API tokens stop working at once, and they cannot sign in."}
        </ConfirmDialog>
      ) : null}
    </>
  );
}
