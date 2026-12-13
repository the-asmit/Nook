import {
  Button,
  ConfirmDialog,
  InlineError,
  Panel,
  Presence,
  RelativeTime,
  RowActions,
  Table,
  Td,
  Th,
  Tr,
  useToast,
} from "@nook/ui";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { client, type Schemas, unwrap } from "../../api/client";
import { keys } from "../../lib/queries";
import { methodName } from "../../lib/signin";
import { AddPasswordDialog, ChangePasswordDialog } from "./PasswordDialogs";

type Row = Schemas["SignInMethod"];
type Provider = Schemas["SignIn"]["providers"][number];

/** Starts linking a provider: the API starts the flow, then the browser goes there. */
function useLink() {
  return useMutation({
    mutationFn: (method: Provider["method"]) =>
      unwrap(client.POST("/api/v1/me/sign-in/link/{method}", { params: { path: { method } } })),
    onSuccess: (data) => {
      window.location.assign(data.redirect_url);
    },
  });
}

/** The ways to sign in to this account, linking and unlinking them. */
export function SignInMethods({
  info,
  email,
  recent,
}: {
  info: Schemas["SignIn"];
  email: string;
  recent: boolean;
}) {
  const queryClient = useQueryClient();
  const notify = useToast();
  const link = useLink();
  const [removing, setRemoving] = useState<Row | null>(null);
  const [dialog, setDialog] = useState<"add" | "change" | null>(null);
  const only = info.methods.length === 1;
  const hasPassword = info.methods.some((m) => m.method === "password");
  const linkable = info.providers.filter((p) => !info.methods.some((m) => m.method === p.method));
  const name = (m: Row) => methodName(m.method, info.providers);
  const blocked = (needsRecent: boolean) =>
    only
      ? { disabled: true, disabledReason: "Your only way to sign in; add another first" }
      : needsRecent && !recent
        ? { disabled: true, disabledReason: "Sign in again first" }
        : {};

  const remove = async (m: Row) => {
    await (m.method === "password"
      ? unwrap(client.DELETE("/api/v1/me/password"))
      : unwrap(
          client.DELETE("/api/v1/me/sign-in/methods/{method_id}", { params: { path: { method_id: m.id } } }),
        ));
    await queryClient.invalidateQueries({ queryKey: keys.signIn });
    notify(m.method === "password" ? "Password removed" : `${name(m)} unlinked`);
  };

  return (
    <Panel
      title="Sign-in methods"
      description="Accounts elsewhere with your email address are never added by themselves: link them here."
      flush
    >
      <Table flush label="Sign-in methods">
        <thead>
          <tr>
            <Th>Method</Th>
            <Th>Account</Th>
            <Th>Added</Th>
            <Th>Last used</Th>
            <Th>
              <span className="sr-only">Actions</span>
            </Th>
          </tr>
        </thead>
        <tbody>
          {info.methods.map((m) => (
            <Tr key={m.id || m.method}>
              <Td className="font-medium whitespace-nowrap">{name(m)}</Td>
              <Td className="text-secondary">{m.email}</Td>
              <Td className="whitespace-nowrap text-secondary">
                <RelativeTime at={m.linked_at} />
              </Td>
              <Td className="whitespace-nowrap text-secondary">
                <RelativeTime at={m.last_used_at} />
              </Td>
              <Td className="text-right">
                <RowActions
                  name={name(m)}
                  actions={[
                    ...(m.method === "password"
                      ? [
                          {
                            label: "Change",
                            accessibleLabel: "Change password",
                            onSelect: () => {
                              setDialog("change");
                            },
                          },
                        ]
                      : []),
                    {
                      label: m.method === "password" ? "Remove" : "Unlink",
                      danger: true,
                      ...blocked(true),
                      onSelect: () => {
                        setRemoving(m);
                      },
                    },
                  ]}
                />
              </Td>
            </Tr>
          ))}
        </tbody>
      </Table>
      {linkable.length > 0 || (info.passwords_enabled && !hasPassword) ? (
        <div className="space-y-3 border-t border-line px-5 py-4">
          <p className="text-sm text-secondary">Add a way to sign in</p>
          <div className="flex flex-wrap gap-2">
            {linkable.map((p) => (
              <Button
                key={p.method}
                disabled={!recent}
                title={recent ? undefined : "Sign in again first"}
                loading={link.isPending && link.variables === p.method}
                onClick={() => {
                  link.mutate(p.method);
                }}
              >
                Link {methodName(p.method, info.providers)}
              </Button>
            ))}
            {info.passwords_enabled && !hasPassword ? (
              <Button
                disabled={!recent}
                title={recent ? undefined : "Sign in again first"}
                onClick={() => {
                  setDialog("add");
                }}
              >
                Add a password
              </Button>
            ) : null}
          </div>
          <InlineError error={link.error} />
        </div>
      ) : null}
      <Presence>
        {dialog === "add" ? (
          <AddPasswordDialog
            email={email}
            onClose={() => {
              setDialog(null);
            }}
          />
        ) : null}
      </Presence>
      <Presence>
        {dialog === "change" ? (
          <ChangePasswordDialog
            onClose={() => {
              setDialog(null);
            }}
          />
        ) : null}
      </Presence>
      <Presence>
        {removing ? (
          <ConfirmDialog
            title={removing.method === "password" ? "Remove your password?" : `Unlink ${name(removing)}?`}
            confirmLabel={removing.method === "password" ? "Remove password" : "Unlink"}
            onConfirm={() => remove(removing)}
            onClose={() => {
              setRemoving(null);
            }}
          >
            {removing.method === "password"
              ? "You will no longer sign in with your email address and password, and two-factor goes with it."
              : `You will no longer sign in with the ${name(removing)} account ${removing.email}. You can link it again later.`}
          </ConfirmDialog>
        ) : null}
      </Presence>
    </Panel>
  );
}
