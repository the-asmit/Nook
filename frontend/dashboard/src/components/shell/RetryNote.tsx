import { Presence, Spinner, useLeaving } from "@nook/ui";
import { type QueryClient, useQueryClient } from "@tanstack/react-query";
import { useSyncExternalStore } from "react";

/** Whether some request failed and is being tried again right now. */
function retrying(client: QueryClient): boolean {
  return client
    .getQueryCache()
    .getAll()
    .some((q) => q.state.fetchStatus === "fetching" && q.state.fetchFailureCount > 0);
}

/** Whether any query is between a failed attempt and its next one. */
export function useRetrying(): boolean {
  const client = useQueryClient();
  return useSyncExternalStore(
    (onChange) => client.getQueryCache().subscribe(onChange),
    () => retrying(client),
  );
}

function Pill() {
  const leaving = useLeaving();
  return (
    <p
      className={`pointer-events-auto flex items-center gap-2 rounded-full border border-line bg-surface px-4 py-2 text-sm text-secondary shadow-float ${
        leaving ? "animate-pop-out" : "animate-pop-in"
      }`}
    >
      <Spinner />
      Still trying... the last request failed, so Nook asks again
    </p>
  );
}

/**
 * Says that Nook is trying again while a failed request is retried (server
 * errors and lost connections are, with backoff), so a page that keeps
 * loading does not look stuck before the error appears.
 */
export function RetryNote() {
  const active = useRetrying();
  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 top-16 z-40 flex justify-center px-4"
    >
      <Presence>{active ? <Pill /> : null}</Presence>
    </div>
  );
}
