import { useEffect, useRef, useState } from "react";

import { followEvents, type StreamEvent } from "../api/sse";

export type StreamState = "idle" | "connecting" | "open" | "ended" | "error";

interface Progress {
  id: string;
  state: StreamState;
  error: unknown;
}

/**
 * Follows an SSE URL while it is not null and the component is mounted;
 * a new URL, or a new restart key for the same URL (a "Reconnect"),
 * starts a new stream. onEvent always sees the latest closure.
 */
export function useEventStream(url: string | null, onEvent: (event: StreamEvent) => void, restartKey = 0) {
  const id = url === null ? null : `${String(restartKey)} ${url}`;
  // Progress belongs to one stream; a new one starts out "connecting".
  const [progress, setProgress] = useState<Progress | null>(null);
  const handler = useRef(onEvent);
  useEffect(() => {
    handler.current = onEvent;
  });
  useEffect(() => {
    if (url === null || id === null) return;
    const abort = new AbortController();
    followEvents(
      url,
      (event) => {
        handler.current(event);
      },
      abort.signal,
      () => {
        setProgress({ id, state: "open", error: null });
      },
    ).then(
      () => {
        if (!abort.signal.aborted) setProgress({ id, state: "ended", error: null });
      },
      (e: unknown) => {
        if (!abort.signal.aborted) setProgress({ id, state: "error", error: e });
      },
    );
    return () => {
      abort.abort();
    };
  }, [url, id]);
  if (id === null) return { state: "idle" as StreamState, error: null };
  if (progress?.id !== id) return { state: "connecting" as StreamState, error: null };
  return { state: progress.state, error: progress.error };
}
