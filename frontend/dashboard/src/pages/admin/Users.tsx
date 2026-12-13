import {
  Table,
  Presence,
  ConfirmDialog,
  ErrorState,
  LoadMore,
  PageHeader,
  Panel,
  RelativeTime,
  SkeletonTable,
  StatusLabel,
  Tag,
  Td,
  Th,
  Tr,
  useToast,
  RowActions,
} from "@nook/ui";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { client, type Schemas, unwrap } from "../../api/client";
import { keys, usePaged } from "../../lib/queries";
import { useSession } from "../../lib/session";
import { methodList } from "../../lib/signin";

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
    notify(disabled ? `Disabled ${u.email}` : `Enabled ${u.email}`);
  };
  const header = (
    <PageHeader
      title="Users"
      description="Everyone who has signed in to this installation. Disabling someone ends their sessions and API tokens at once."
    />
  );
  if (users.isPending) {
    return (
      <>
        {header}
        <SkeletonTable label="Loading users" columns={6} rows={3} />
      </>
    );
  }
  if (users.isError) {
    return (
      <>
        {header}
        <ErrorState error={users.error} onRetry={() => void users.refetch()} />
      </>
    );
  }
  return (
    <>
      {header}
      <Panel flush>
        <Table flush label="Users">
          <thead>
            <tr>
              <Th>User</Th>
              <Th>Status</Th>
              <Th>Signs in with</Th>
              <Th>Last sign-in</Th>
              <Th>Joined</Th>
              <Th>
                <span className="sr-only">Actions</span>
              </Th>
            </tr>
          </thead>
          <tbody>
            {users.items.map((u) => (
              <Tr key={u.id}>
                <Td>
                  <div className="flex items-center gap-2 font-medium">
                    {u.name || u.email}
                    {u.is_instance_admin ? <Tag>Instance admin</Tag> : null}
                  </div>
                  {u.name ? <div className="mt-0.5 text-sm text-muted">{u.email}</div> : null}
                </Td>
                <Td className="whitespace-nowrap">
                  <StatusLabel
                    status={
                      u.disabled_at ? { label: "Disabled", tone: "off" } : { label: "Active", tone: "ok" }
                    }
                  />
                </Td>
                <Td className="text-secondary">
                  <div>{methodList(u.sign_in_methods)}</div>
                  {u.sign_in_methods.includes("password") ? (
                    <div className="mt-0.5 text-xs text-muted">
                      {u.two_factor ? "Two-factor on" : "No two-factor"}
                    </div>
                  ) : null}
                </Td>
                <Td className="whitespace-nowrap text-secondary">
                  <RelativeTime at={u.last_login_at} />
                </Td>
                <Td className="whitespace-nowrap text-secondary">
                  <RelativeTime at={u.created_at} />
                </Td>
                <Td className="text-right">
                  {u.id === me.user.id ? (
                    <span className="text-sm text-muted">You</span>
                  ) : (
                    <RowActions
                      name={u.email}
                      actions={[
                        {
                          label: u.disabled_at ? "Enable" : "Disable",
                          danger: !u.disabled_at,
                          onSelect: () => {
                            setChanging(u);
                          },
                        },
                      ]}
                    />
                  )}
                </Td>
              </Tr>
            ))}
          </tbody>
        </Table>
        <div className="px-5 pb-4 empty:hidden">
          <LoadMore query={users} />
        </div>
      </Panel>
      <Presence>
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
      </Presence>
    </>
  );
}
