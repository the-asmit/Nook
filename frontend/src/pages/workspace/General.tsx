import { useMutation, useQueryClient } from "@tanstack/react-query";
import { type SubmitEvent, useState } from "react";
import { useNavigate } from "react-router";

import { client, unwrap } from "../../api/client";
import { Button } from "../../components/Button";
import { ConfirmDialog } from "../../components/Dialog";
import { TextField } from "../../components/Field";
import { RoleNotice, Section } from "../../components/Layout";
import { InlineError } from "../../components/States";
import { useToast } from "../../components/Toast";
import { keys } from "../../lib/queries";
import { can } from "../../lib/roles";
import { useWorkspaceContext } from "./WorkspaceLayout";

/** Renaming and deleting the workspace. */
export function WorkspaceGeneral() {
  const workspace = useWorkspaceContext();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const notify = useToast();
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
      notify("Workspace renamed.");
    },
  });
  const remove = async () => {
    await unwrap(client.DELETE("/api/v1/workspaces/{slug}", path));
    await queryClient.invalidateQueries({ queryKey: keys.workspaces });
    notify(`Deleted ${workspace.name}.`);
    await navigate("/", { replace: true });
  };
  const submit = (e: SubmitEvent) => {
    e.preventDefault();
    save.mutate();
  };
  return (
    <div className="space-y-6">
      <Section title="Name">
        <form onSubmit={submit} className="flex flex-wrap items-end gap-3">
          <div className="min-w-64 flex-1">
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
        <div className="mt-3 space-y-2">
          {!rename.allowed ? <RoleNotice>{rename.reason}</RoleNotice> : null}
          <InlineError error={save.error} />
        </div>
      </Section>
      {!workspace.personal ? (
        <Section
          tone="danger"
          title="Delete workspace"
          description="Deletes the workspace with all its apps, deployments and databases. This cannot be undone."
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            {deletion.allowed ? <span /> : <RoleNotice>{deletion.reason}</RoleNotice>}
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
        </Section>
      ) : null}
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
          Every app in it stops and is removed, with its deployments, images, logs and database.
        </ConfirmDialog>
      ) : null}
    </div>
  );
}
