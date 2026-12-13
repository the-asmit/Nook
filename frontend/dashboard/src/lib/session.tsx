import { useMutation, useQueryClient } from "@tanstack/react-query";
import { createContext, type ReactNode, use, useEffect } from "react";

import { ApiError, client, type Schemas, setCsrfToken, unwrap } from "../api/client";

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

/**
 * Signing out: the session ends on the server first. Only once the server
 * confirms (or says there is no session any more) is the local state
 * cleared and the dashboard left; a failure stays on screen so the person
 * knows they are still signed in and can try again. Network errors and
 * server errors are retried twice first.
 */
export function useSignOut() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      try {
        await unwrap(client.POST("/api/v1/auth/logout"));
      } catch (e) {
        // No session any more: already signed out.
        if (!(e instanceof ApiError && e.status === 401)) throw e;
      }
    },
    retry: (failures, error) =>
      failures < 2 && error instanceof ApiError && (error.status === 0 || error.status >= 500),
    retryDelay: (attempt) => 500 * 2 ** attempt,
    onSuccess: () => {
      setCsrfToken("");
      queryClient.clear();
      window.location.assign("/signed-out");
    },
  });
}
