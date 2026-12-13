import {
  Button,
  ConfirmDialog,
  Details,
  Dialog,
  InlineError,
  Panel,
  Presence,
  StatusLabel,
  useToast,
} from "@nook/ui";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useId, useState } from "react";

import { client, type Schemas, unwrap } from "../../api/client";
import { keys } from "../../lib/queries";
import {
  EnableButton,
  RecoveryCodes,
  ScanStep,
  useBeginTwoFactor,
  useEnableTwoFactor,
} from "./TwoFactorSetup";

/** Setting up two-factor in a dialog: scan and confirm, then the codes. */
function SetupDialog({ setup, onClose }: { setup: Schemas["TwoFactorSetup"]; onClose: () => void }) {
  const queryClient = useQueryClient();
  const formId = useId();
  const enable = useEnableTwoFactor();
  const codes = enable.data?.recovery_codes;
  const close = () => {
    void queryClient.invalidateQueries({ queryKey: keys.signIn });
    onClose();
  };
  if (codes) {
    return (
      <Dialog
        title="Two-factor is on"
        description="Save your recovery codes now."
        onClose={close}
        footer={
          <Button variant="primary" onClick={close}>
            Done
          </Button>
        }
      >
        <RecoveryCodes codes={codes} />
      </Dialog>
    );
  }
  return (
    <Dialog
      title="Set up two-factor"
      description="Every password sign-in will also ask for a code from your phone."
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <EnableButton formId={formId} enable={enable} />
        </>
      }
    >
      <ScanStep setup={setup} formId={formId} enable={enable} />
    </Dialog>
  );
}

/** Two-factor for password sign-ins: its state and what can be done. */
export function TwoFactorPanel({ info, recent }: { info: Schemas["SignIn"]; recent: boolean }) {
  const queryClient = useQueryClient();
  const notify = useToast();
  const begin = useBeginTwoFactor();
  const [setup, setSetup] = useState<Schemas["TwoFactorSetup"] | null>(null);
  const [turningOff, setTurningOff] = useState(false);
  const renew = useMutation({
    mutationFn: () => unwrap(client.POST("/api/v1/me/two-factor/recovery-codes")),
    onSettled: () => queryClient.invalidateQueries({ queryKey: keys.signIn }),
  });
  const tf = info.two_factor;
  const hasPassword = info.methods.some((m) => m.method === "password");
  const needsRecent = recent ? undefined : "Sign in again first";

  let body;
  if (!hasPassword) {
    body = (
      <p className="text-base text-secondary">
        Two-factor protects sign-ins with your password. Add a password first if you want one.
      </p>
    );
  } else if (tf.enabled) {
    body = (
      <div className="space-y-4">
        <Details
          columns={2}
          items={[
            ["Status", <StatusLabel key="s" status={{ label: "On", tone: "ok" }} />],
            [
              "Recovery codes",
              <StatusLabel
                key="r"
                status={
                  tf.recovery_codes <= 2
                    ? {
                        label: `${tf.recovery_codes} left`,
                        tone: "warn",
                        detail: "Make new ones before they run out",
                      }
                    : { label: `${tf.recovery_codes} left`, tone: "ok" }
                }
              />,
            ],
          ]}
        />
        <div className="flex flex-wrap gap-2">
          <Button
            loading={renew.isPending}
            disabled={!recent}
            title={needsRecent}
            onClick={() => {
              renew.mutate();
            }}
          >
            Make new recovery codes
          </Button>
          <Button
            variant="danger-outline"
            disabled={!recent || tf.required}
            title={tf.required ? "This installation requires two-factor" : needsRecent}
            onClick={() => {
              setTurningOff(true);
            }}
          >
            Turn off
          </Button>
        </div>
        <InlineError error={renew.error} />
      </div>
    );
  } else {
    body = (
      <div className="space-y-4">
        <p className="text-base text-secondary">
          Off. With two-factor, someone who learns your password still cannot sign in without your phone.
        </p>
        <Button
          variant="primary"
          loading={begin.isPending}
          disabled={!recent}
          title={needsRecent}
          onClick={() => {
            begin.mutate(undefined, { onSuccess: setSetup });
          }}
        >
          Set up two-factor
        </Button>
        <InlineError error={begin.error} />
      </div>
    );
  }

  return (
    <Panel
      title="Two-factor"
      description="A code from an authenticator app at every password sign-in. Google, GitHub and single sign-on use their own protection."
    >
      {body}
      <Presence>
        {setup ? (
          <SetupDialog
            setup={setup}
            onClose={() => {
              setSetup(null);
            }}
          />
        ) : null}
      </Presence>
      <Presence>
        {renew.data ? (
          <Dialog
            title="New recovery codes"
            description="The old ones no longer work."
            onClose={() => {
              renew.reset();
            }}
            footer={
              <Button
                variant="primary"
                onClick={() => {
                  renew.reset();
                }}
              >
                Done
              </Button>
            }
          >
            <RecoveryCodes codes={renew.data.recovery_codes} />
          </Dialog>
        ) : null}
      </Presence>
      <Presence>
        {turningOff ? (
          <ConfirmDialog
            title="Turn off two-factor?"
            confirmLabel="Turn off"
            onConfirm={async () => {
              await unwrap(client.DELETE("/api/v1/me/two-factor"));
              await queryClient.invalidateQueries({ queryKey: keys.signIn });
              notify("Two-factor is off");
            }}
            onClose={() => {
              setTurningOff(false);
            }}
          >
            Your password alone will sign you in again, and your recovery codes stop working.
          </ConfirmDialog>
        ) : null}
      </Presence>
    </Panel>
  );
}
