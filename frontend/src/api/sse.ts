import { errorFromResponse, networkError, signInAgain } from "./client";

/** One Server-Sent Event: its name and its data (JSON from the API). */
export interface StreamEvent {
  event: string;
  data: string;
}

/**
 * Parses one event block ("event: line\ndata: {...}"); comments such as
 * keepalives give null.
 */
export function parseEventBlock(block: string): StreamEvent | null {
  let event = "message";
  const data: string[] = [];
  for (const line of block.split("\n")) {
    if (line === "" || line.startsWith(":")) continue;
    const colon = line.indexOf(":");
    const field = colon === -1 ? line : line.slice(0, colon);
    let value = colon === -1 ? "" : line.slice(colon + 1);
    if (value.startsWith(" ")) value = value.slice(1);
    if (field === "event") event = value;
    else if (field === "data") data.push(value);
  }
  return data.length === 0 ? null : { event, data: data.join("\n") };
}

/**
 * Follows an SSE endpoint with fetch rather than EventSource: it sends the
 * session cookie the same way, but also reports the HTTP status (401, 404,
 * 429) and never reconnects on its own, so each view decides whether to
 * retry. onOpen runs once the server accepted the stream. Resolves when
 * the server ends it.
 */
export async function followEvents(
  url: string,
  onEvent: (event: StreamEvent) => void,
  signal: AbortSignal,
  onOpen?: () => void,
): Promise<void> {
  let response: Response;
  try {
    response = await fetch(url, {
      headers: { Accept: "text/event-stream" },
      credentials: "same-origin",
      cache: "no-store",
      signal,
    });
  } catch (e) {
    if (signal.aborted) return;
    throw e instanceof DOMException && e.name === "AbortError" ? e : networkError();
  }
  if (!response.ok) {
    if (response.status === 401) signInAgain();
    throw await errorFromResponse(response);
  }
  if (!response.body) throw networkError();
  onOpen?.();
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += value.replaceAll("\r\n", "\n");
      let end = buffer.indexOf("\n\n");
      while (end !== -1) {
        const parsed = parseEventBlock(buffer.slice(0, end));
        buffer = buffer.slice(end + 2);
        if (parsed) onEvent(parsed);
        end = buffer.indexOf("\n\n");
      }
    }
  } catch (e) {
    if (signal.aborted) return;
    throw e instanceof Error ? networkError() : e;
  } finally {
    reader.releaseLock();
  }
}
