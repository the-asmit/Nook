import { Button, ConfirmDialog, Notice, Panel, Presence, RoleNotice, useToast } from "@nook/ui";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import type { Schemas } from "../../api/client";
import { client, unwrap } from "../../api/client";
import { keys } from "../../lib/queries";
import { useSession } from "../../lib/session";

/** On the app page while the app may run as root. */
export function RootWarning({ app }: { app: Schemas["App"] }) {
  if (!app.run_as_root_allowed) return null;
  return (
    <Notice>
      <p>
        This app may run as root: an instance admin allowed it. A container running as root weakens the
        isolation between the app and its node. Give the Dockerfile a non-root <code>USER</code> and ask an
        admin to turn this off.
      </p>
    </Notice>
  );
}

/**
 * Whether the app's image may run as root. Everyone sees it; only instance
 * admins change it (the server checks).
 */
export function RunAsRootPanel({ ws, app }: { ws: string; app: Schemas["App"] }) {
  const me = useSession();
  const queryClient = useQueryClient();
  const notify = useToast();
  const [confirm, setConfirm] = useState(false);
  const allowed = app.run_as_root_allowed;

  const change = async () => {
    await unwrap(
      client.PUT("/api/v1/admin/workspaces/{slug}/apps/{app}/run-as-root", {
        params: { path: { slug: ws, app: app.slug } },
        body: { allowed: !allowed },
      }),
    );
    await queryClient.invalidateQueries({ queryKey: keys.app(ws, app.slug) });
    notify(
      allowed ? "Root is no longer allowed from the next release" : "Root is allowed from the next release",
    );
  };

  return (
    <Panel
      title="Run as root"
      description={
        allowed
          ? "Allowed by an instance admin: releases of an image without a non-root USER go ahead."
          : "Not allowed: a release of an image without a non-root USER fails and says how to fix the Dockerfile."
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        {me.user.is_instance_admin ? <span /> : <RoleNotice>Only instance admins change this</RoleNotice>}
        <Button
          variant={allowed ? "secondary" : "danger-outline"}
          disabled={!me.user.is_instance_admin}
          onClick={() => {
            setConfirm(true);
          }}
        >
          {allowed ? "Stop allowing root" : "Allow root"}
        </Button>
      </div>
      <Presence>
        {confirm ? (
          <ConfirmDialog
            title={
              allowed ? `Stop allowing ${app.slug} to run as root?` : `Allow ${app.slug} to run as root?`
            }
            confirmLabel={allowed ? "Stop allowing root" : "Allow root"}
            tone={allowed ? "primary" : "danger"}
            onConfirm={change}
            onClose={() => {
              setConfirm(false);
            }}
          >
            {allowed
              ? "The next release fails if the image still runs as root; what runs now keeps running."
              : "Its next release may run as root. That weakens the isolation between the app and its node; prefer a non-root USER in the Dockerfile. The change is audited."}
          </ConfirmDialog>
        ) : null}
      </Presence>
    </Panel>
  );
}
