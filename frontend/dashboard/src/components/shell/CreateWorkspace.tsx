import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Button, Dialog, InlineError, TextField } from "@nook/ui";
import { type SubmitEvent, useRef, useState } from "react";
import { useNavigate } from "react-router";

import { client, unwrap } from "../../api/client";
import { keys } from "../../lib/queries";

/** Lower-case, hyphens, from a name: "Data Team" becomes "data-team". */
export function slugify(name: string): string {
  return name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
}

/** Creates a workspace the user owns and opens it. */
export function CreateWorkspaceDialog({ onClose }: { onClose: () => void }) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const nameRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [slugEdited, setSlugEdited] = useState(false);
  const create = useMutation({
    mutationFn: () =>
      unwrap(
        client.POST("/api/v1/workspaces", {
          body: { name: name.trim(), slug: slugEdited ? slug : slugify(name) },
        }),
      ),
    onSuccess: async (ws) => {
      await queryClient.invalidateQueries({ queryKey: keys.workspaces });
      onClose();
      await navigate(`/w/${ws.slug}`);
    },
  });
  const effectiveSlug = slugEdited ? slug : slugify(name);
  const submit = (e: SubmitEvent) => {
    e.preventDefault();
    if (name.trim() && effectiveSlug) create.mutate();
  };
  return (
    <Dialog
      title="Create a workspace"
      description="A workspace holds apps and the people who manage them. You become its owner."
      onClose={onClose}
      initialFocus={nameRef}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button
            type="submit"
            form="create-workspace"
            variant="primary"
            loading={create.isPending}
            disabled={!name.trim() || !effectiveSlug}
          >
            Create workspace
          </Button>
        </>
      }
    >
      <form id="create-workspace" onSubmit={submit} className="space-y-4">
        <TextField
          ref={nameRef}
          label="Name"
          value={name}
          maxLength={100}
          onChange={(e) => {
            setName(e.target.value);
          }}
          required
        />
        <TextField
          label="Slug"
          hint="Part of every app's address: <app>--<slug>. Lower-case letters, digits and single hyphens."
          value={effectiveSlug}
          onChange={(e) => {
            setSlugEdited(true);
            setSlug(e.target.value.toLowerCase());
          }}
          className="font-mono"
          required
        />
        <InlineError error={create.error} />
      </form>
    </Dialog>
  );
}
