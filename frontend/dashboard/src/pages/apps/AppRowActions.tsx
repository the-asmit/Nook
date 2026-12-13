import { Presence, RowActions, useToast } from "@nook/ui";
import { useState } from "react";
import { useNavigate } from "react-router";

import type { Schemas } from "../../api/client";
import { StopDialog } from "../../components/StopDialog";
import { useRuntime } from "../../lib/runtime";

/**
 * An app's actions in the apps list, in the shared row menu: open it, wake,
 * start or stop it (stopping asks first, as on its page), copy its address
 * and go to its settings.
 */
export function AppRowActions({ ws, app }: { ws: string; app: Schemas["AppListItem"] }) {
  const { start, wake, stop } = useRuntime(ws, app.slug);
  const navigate = useNavigate();
  const notify = useToast();
  const [confirmStop, setConfirmStop] = useState(false);
  const failed = (e: Error) => {
    notify(e.message, "danger");
  };
  const runtime =
    app.health === "sleeping"
      ? {
          label: "Wake",
          loading: wake.isPending,
          onSelect: () => {
            wake.mutate(undefined, { onError: failed });
          },
        }
      : app.desired_state === "stopped"
        ? {
            label: "Start",
            loading: start.isPending,
            onSelect: () => {
              start.mutate(undefined, { onError: failed });
            },
          }
        : {
            label: "Stop",
            danger: true,
            disabled: app.health === "not_deployed",
            disabledReason: "Nothing runs yet",
            onSelect: () => {
              setConfirmStop(true);
            },
          };
  return (
    <>
      <RowActions
        name={app.slug}
        actions={[
          {
            label: "Open app",
            disabled: !app.url,
            disabledReason: "No address yet",
            onSelect: () => {
              if (app.url) window.open(app.url, "_blank", "noopener,noreferrer");
            },
          },
          runtime,
          {
            label: "Copy address",
            disabled: !app.url,
            disabledReason: "No address yet",
            onSelect: () => {
              if (!app.url) return;
              navigator.clipboard.writeText(app.url).then(
                () => {
                  notify("Address copied");
                },
                () => {
                  notify("The browser did not allow copying the address", "danger");
                },
              );
            },
          },
          {
            label: "Settings",
            onSelect: () => {
              void navigate(`apps/${app.slug}/settings`);
            },
          },
        ]}
      />
      <Presence>
        {confirmStop ? (
          <StopDialog
            slug={app.slug}
            onConfirm={stop}
            onClose={() => {
              setConfirmStop(false);
            }}
          />
        ) : null}
      </Presence>
    </>
  );
}
