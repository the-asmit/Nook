import { Button, InlineError, Mark } from "@nook/ui";
import { useId } from "react";

import { useSession, useSignOut, useTitle } from "../lib/session";
import {
  EnableButton,
  RecoveryCodes,
  ScanStep,
  useBeginTwoFactor,
  useEnableTwoFactor,
} from "./account/TwoFactorSetup";

/**
 * The only screen of a session limited to setting up two-factor (the
 * installation requires it for password accounts and this one has none):
 * set it up, save the recovery codes, then continue to Nook.
 */
export function RequiredTwoFactor() {
  useTitle("Set up two-factor");
  const me = useSession();
  const formId = useId();
  const begin = useBeginTwoFactor();
  const signOut = useSignOut();
  const enable = useEnableTwoFactor();
  const codes = enable.data?.recovery_codes;

  let step;
  if (codes) {
    step = (
      <>
        <h1 className="text-2xl font-semibold tracking-title text-fg">Two-factor is on</h1>
        <RecoveryCodes codes={codes} />
        <div className="flex justify-end">
          <Button
            variant="primary"
            onClick={() => {
              // A full load: the session is no longer limited.
              window.location.assign("/");
            }}
          >
            Continue to Nook
          </Button>
        </div>
      </>
    );
  } else if (begin.data) {
    step = (
      <>
        <h1 className="text-2xl font-semibold tracking-title text-fg">Scan the code</h1>
        <ScanStep setup={begin.data} formId={formId} enable={enable} />
        <div className="flex justify-end">
          <EnableButton formId={formId} enable={enable} />
        </div>
      </>
    );
  } else {
    step = (
      <>
        <h1 className="text-2xl font-semibold tracking-title text-fg">Set up two-factor to continue</h1>
        <p className="text-base text-secondary">
          This installation requires two-factor for accounts that sign in with a password. You need an
          authenticator app on your phone; it takes about a minute.
        </p>
        <div className="flex justify-end">
          <Button
            variant="primary"
            loading={begin.isPending}
            onClick={() => {
              begin.mutate();
            }}
          >
            Set up two-factor
          </Button>
        </div>
        <InlineError error={begin.error} />
      </>
    );
  }

  return (
    <div className="flex min-h-dvh flex-col items-center bg-canvas px-4 py-10 sm:py-16">
      <div className="w-full max-w-lg">
        <div className="mb-6 flex items-center gap-2 text-fg">
          <Mark className="[&_path]:fill-canvas" />
          <span className="text-base font-medium">Nook</span>
        </div>
        <main className="space-y-5 rounded-xl border border-line bg-surface p-6 sm:p-8">{step}</main>
        <p className="mt-4 text-sm text-muted">
          Signed in as {me.user.email}.{" "}
          <button
            type="button"
            className="cursor-pointer text-link underline-offset-2 hover:underline disabled:cursor-not-allowed"
            disabled={signOut.isPending}
            onClick={() => {
              signOut.mutate();
            }}
          >
            {signOut.isPending ? "Signing out" : "Sign out"}
          </button>
        </p>
        {signOut.isError ? (
          <div className="mt-2">
            <InlineError error={signOut.error} />
          </div>
        ) : null}
      </div>
    </div>
  );
}
