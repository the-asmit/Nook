import {
  Presence,
  absoluteTime,
  Button,
  ConfirmDialog,
  CopyValue,
  Details,
  InlineError,
  PageHeader,
  Panel,
  RoleNotice,
  TextField,
  useToast,
} from "@nook/ui";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { type SubmitEvent, useState } from "react";
import { Link, useNavigate } from "react-router";

import { client, type Schemas, unwrap } from "../../api/client";
import { keys, usePaged } from "../../lib/queries";
import { can } from "../../lib/roles";
import { useTitle } from "../../lib/session";
import { roleLabel } from "./Members";
import { useWorkspaceContext } from "./WorkspaceLayout";

/** "an owner", "an admin", "a member". */
export function withArticle(role: Schemas["Role"]): string {
  return `${role === "member" ? "a" : "an"} ${role}`;
}

/** How many members, from the first page of the list. */
function MemberCount({ workspace }: { workspace: Schemas["Workspace"] }) {
  const members = usePaged<Schemas["Member"]>(keys.members(workspace.slug), (cursor) =>
    unwrap(
      client.GET("/api/v1/workspaces/{slug}/members", {
        params: { path: { slug: workspace.slug }, query: { limit: 100, cursor } },
      }),
    ),
  );
  if (members.isPending || members.isError) return <span className="text-muted">Unknown</span>;
  const n = members.items.length;
  return (
    <Link to={`/w/${workspace.slug}/members`} className="text-link hover:underline">
      {members.hasNextPage ? `More than ${n}` : n} {n === 1 && !members.hasNextPage ? "member" : "members"}
    </Link>
  );
}

/** The workspace's details, its name, and deleting it. */
export function WorkspaceSettings() {
  const workspace = useWorkspaceContext();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const notify = useToast();
  useTitle("Settings", workspace.name);
  const rename = can(workspace.role, "renameWorkspace");
  const deletion = can(workspace.role, "deleteWorkspace");
  const [name, setName] = useState(workspace.name);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const path = { params: { path: { slug: workspace.slug } } };

  const save = useMutation({
    mutationFn: () =>
      unwrap(client.PATCH("/api/v1/workspaces/{slug}", { ...path, body: { name: name.trim() } })),
    onSuccess: async (data) => {
      queryClient.setQueryData(keys.workspace(workspace.slug), data);
      await queryClient.invalidateQueries({ queryKey: keys.workspaces });
      notify("Workspace renamed");
    },
  });
  const remove = async () => {
    await unwrap(client.DELETE("/api/v1/workspaces/{slug}", path));
    await queryClient.invalidateQueries({ queryKey: keys.workspaces });
    notify(`Deleted ${workspace.name}`);
    await navigate("/", { replace: true });
  };
  const submit = (e: SubmitEvent) => {
    e.preventDefault();
    save.mutate();
  };
  return (
    <>
      <PageHeader
        title="Settings"
        description={
          workspace.personal
            ? `Your personal workspace, where you are ${withArticle(workspace.role)}`
            : `You are ${withArticle(workspace.role)} of ${workspace.name}`
        }
      />
      <div className="space-y-6">
        <Panel>
          <Details
            columns={4}
            items={[
              ["Slug", <CopyValue key="s" value={workspace.slug} />],
              ["Created", <span key="c">{absoluteTime(workspace.created_at)}</span>],
              ["Members", <MemberCount key="m" workspace={workspace} />],
              ["Your role", roleLabel(workspace.role)],
            ]}
          />
        </Panel>

        <Panel
          title="Name"
          description="Shown in the sidebar and on pages. The slug in addresses stays the same."
        >
          <form onSubmit={submit} className="flex flex-wrap items-end gap-3">
            <div className="w-full max-w-md">
              <TextField
                label="Workspace name"
                value={name}
                maxLength={100}
                disabled={!rename.allowed}
                onChange={(e) => {
                  setName(e.target.value);
                }}
                required
              />
            </div>
            <Button
              type="submit"
              variant="primary"
              loading={save.isPending}
              disabled={!rename.allowed || name.trim() === "" || name.trim() === workspace.name}
            >
              Save
            </Button>
          </form>
          <div className="mt-3 space-y-2 empty:hidden">
            {!rename.allowed ? <RoleNotice>{rename.reason}</RoleNotice> : null}
            <InlineError error={save.error} />
          </div>
        </Panel>

        <section aria-labelledby="danger-zone" className="space-y-3">
          <h2 id="danger-zone" className="text-base font-medium text-fg">
            Danger zone
          </h2>
          <Panel tone="danger">
            {workspace.personal ? (
              <div>
                <p className="text-base font-medium text-fg">Delete workspace</p>
                <p className="mt-1 text-sm text-secondary">
                  Your personal workspace stays as long as your account exists, so it cannot be deleted.
                </p>
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="min-w-0 flex-1">
                  <p className="text-base font-medium text-fg">Delete workspace</p>
                  <p className="mt-1 text-sm text-secondary">
                    Remove every app first. Deleting removes the workspace, its members and invitations. This
                    cannot be undone.
                  </p>
                  {!deletion.allowed ? (
                    <div className="mt-3">
                      <RoleNotice>{deletion.reason}</RoleNotice>
                    </div>
                  ) : null}
                </div>
                <Button
                  variant="danger"
                  disabled={!deletion.allowed}
                  onClick={() => {
                    setConfirmDelete(true);
                  }}
                >
                  Delete workspace
                </Button>
              </div>
            )}
          </Panel>
        </section>
      </div>
      <Presence>
        {confirmDelete ? (
          <ConfirmDialog
            title={`Delete ${workspace.name}?`}
            confirmLabel="Delete workspace"
            confirmText={workspace.slug}
            onConfirm={remove}
            onClose={() => {
              setConfirmDelete(false);
            }}
          >
            Its members lose access and its open invitations stop working. A workspace that still has apps
            cannot be deleted.
          </ConfirmDialog>
        ) : null}
      </Presence>
    </>
  );
}
