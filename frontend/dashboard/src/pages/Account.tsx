import {
  ButtonLink,
  Details,
  ErrorState,
  Notice,
  PageHeader,
  Panel,
  RelativeTime,
  SkeletonPanel,
  useToast,
} from "@nook/ui";
import { useQuery } from "@tanstack/react-query";
import { useEffect } from "react";
import { useSearchParams } from "react-router";

import { client, type Schemas, unwrap } from "../api/client";
import { keys } from "../lib/queries";
import { useSession, useTitle } from "../lib/session";
import { type Method, methodName, reauthURL, signedInRecently } from "../lib/signin";
import { SignInMethods } from "./account/SignInMethods";
import { Tokens } from "./account/Tokens";
import { TwoFactorPanel } from "./account/TwoFactorPanel";

/** How the user signs in: methods, two-factor, and the recent sign-in some changes need. */
function SignInSection({ email }: { email: string }) {
  const info = useQuery({
    queryKey: keys.signIn,
    queryFn: () => unwrap(client.GET("/api/v1/me/sign-in")),
    // The recent sign-in window closes while the page is open.
    refetchInterval: 60_000,
  });
  if (info.isPending) return <SkeletonPanel label="Loading sign-in methods" />;
  if (info.isError) return <ErrorState error={info.error} onRetry={() => void info.refetch()} />;
  return (
    <SignInPanels info={info.data} recent={signedInRecently(info.data, info.dataUpdatedAt)} email={email} />
  );
}

/** The sign-in panels, once the methods are known. */
function SignInPanels({ info, recent, email }: { info: Schemas["SignIn"]; recent: boolean; email: string }) {
  useLinkedNotice(info.providers);
  return (
    <>
      {recent ? null : (
        <Notice>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p>
              Changing how you sign in (linking, unlinking, passwords, two-factor) needs a sign-in from the
              last 10 minutes.
            </p>
            <ButtonLink size="sm" href={reauthURL("/account")}>
              Sign in again
            </ButtonLink>
          </div>
        </Notice>
      )}
      <SignInMethods info={info} email={email} recent={recent} />
      {info.passwords_enabled ? <TwoFactorPanel info={info} recent={recent} /> : null}
    </>
  );
}

function isProvider(m: string): m is Method {
  return m === "google" || m === "github" || m === "oidc";
}

/** Confirms a provider account linked on the way back from the provider. */
function useLinkedNotice(providers: Schemas["SignIn"]["providers"]) {
  const [params, setParams] = useSearchParams();
  const notify = useToast();
  const linked = params.get("linked");
  useEffect(() => {
    if (!linked) return;
    if (isProvider(linked)) notify(`${methodName(linked, providers)} linked`);
    setParams({}, { replace: true });
  }, [linked, notify, setParams, providers]);
}

/** The signed-in user: profile, how they sign in, and their API tokens. */
export function Account() {
  useTitle("Account");
  const me = useSession();
  return (
    <>
      <PageHeader
        title="Account"
        description="Your profile, how you sign in, and the API tokens that act as you"
      />
      <div className="space-y-6">
        <Panel title="Profile">
          <Details
            columns={4}
            items={[
              ["Name", me.user.name || null],
              ["Email", me.user.email],
              ["Instance role", me.user.is_instance_admin ? "Instance admin" : "User"],
              ["Last sign-in", <RelativeTime key="l" at={me.user.last_login_at} />],
            ]}
          />
        </Panel>
        <SignInSection email={me.user.email} />
        <Tokens />
      </div>
    </>
  );
}
