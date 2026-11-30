import { Button, Dialog, InlineError, TextArea, useToast } from "@nook/ui";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { type SubmitEvent, useState } from "react";

import { client, type Schemas, unwrap } from "../../api/client";
import { keys } from "../../lib/queries";

/** Parses "key=value" lines into labels. */
export function parseLabels(text: string): { labels: Record<string, string>; error: string } {
  const labels: Record<string, string> = {};
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (!line) continue;
    const eq = line.indexOf("=");
    if (eq < 1) return { labels, error: `"${line}" is not key=value` };
    labels[line.slice(0, eq).trim()] = line.slice(eq + 1).trim();
  }
  return { labels, error: "" };
}

/** Edits a node's labels as key=value lines. */
export function LabelsDialog({ node, onClose }: { node: Schemas["Node"]; onClose: () => void }) {
  const queryClient = useQueryClient();
  const notify = useToast();
  const [text, setText] = useState(
    Object.entries(node.labels)
      .map(([k, v]) => `${k}=${v}`)
      .join("\n"),
  );
  const parsed = parseLabels(text);
  const save = useMutation({
    mutationFn: () =>
      unwrap(
        client.PUT("/api/v1/nodes/{node}/labels", {
          params: { path: { node: node.name } },
          body: { labels: parsed.labels },
        }),
      ),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: keys.nodes });
      notify(`Labels of ${node.name} saved`);
      onClose();
    },
  });
  const submit = (e: SubmitEvent) => {
    e.preventDefault();
    if (!parsed.error) save.mutate();
  };
  return (
    <Dialog
      title={`Labels of ${node.name}`}
      description="One key=value per line. nook.database=true prefers the node for the app database server."
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button
            type="submit"
            form="labels-form"
            variant="primary"
            loading={save.isPending}
            disabled={parsed.error !== ""}
          >
            Save labels
          </Button>
        </>
      }
    >
      <form id="labels-form" onSubmit={submit} className="space-y-4">
        <TextArea
          label="Labels"
          value={text}
          onChange={(e) => {
            setText(e.target.value);
          }}
          rows={5}
          spellCheck={false}
          error={parsed.error || undefined}
          className="font-mono"
        />
        <InlineError error={save.error} />
      </form>
    </Dialog>
  );
}
