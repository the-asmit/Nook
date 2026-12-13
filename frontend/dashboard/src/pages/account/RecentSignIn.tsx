import { ButtonLink, Dialog, Presence } from "@nook/ui";
import { useCallback, useState } from "react";

import { reauthURL } from "../../lib/signin";

/**
 * Changes to how someone signs in (linking, unlinking, passwords,
 * two-factor) need a sign-in from the last 10 minutes. The controls stay
 * enabled; trying one without a recent sign-in explains that and offers
 * the sign-in, instead of a warning shown all the time.
 */
export function useRecentSignIn(recent: boolean) {
  const [asking, setAsking] = useState(false);
  const guard = useCallback(
    (action: () => void) => () => {
      if (recent) action();
      else setAsking(true);
    },
    [recent],
  );
  const dialog = (
    <Presence>
      {asking ? (
        <Dialog
          title="Sign in again to continue"
          description="Changing how you sign in needs a sign-in from the last 10 minutes, so that someone at an unlocked computer cannot take over your account."
          onClose={() => {
            setAsking(false);
          }}
          footer={
            <ButtonLink variant="primary" href={reauthURL("/account")}>
              Sign in again
            </ButtonLink>
          }
        />
      ) : null}
    </Presence>
  );
  return { guard, dialog };
}
