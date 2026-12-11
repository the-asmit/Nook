import { createContext, type ReactNode, use, useEffect } from "react";

import { client, type Schemas, unwrap } from "../api/client";

const SessionContext = createContext<Schemas["Me"] | null>(null);

/** Provides the signed-in user to the pages. */
export function SessionProvider({ me, children }: { me: Schemas["Me"]; children: ReactNode }) {
  return <SessionContext value={me}>{children}</SessionContext>;
}

/** The signed-in user (inside SessionProvider). */
export function useSession(): Schemas["Me"] {
  const me = use(SessionContext);
  if (!me) throw new Error("useSession needs a SessionProvider");
  return me;
}

/** Sets the document title: "<page> - Nook". */
export function useTitle(...parts: (string | undefined)[]) {
  const title = [...parts.filter(Boolean), "Nook"].join(" - ");
  useEffect(() => {
    document.title = title;
  }, [title]);
}

/** Ends the session on the server, then leaves the dashboard either way. */
export async function signOut() {
  try {
    await unwrap(client.POST("/api/v1/auth/logout"));
  } finally {
    window.location.assign("/signed-out");
  }
}
