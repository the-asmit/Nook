import createClient, { type Middleware } from "openapi-fetch";

import type { components, paths } from "./schema";

/** Every schema of the API (api/openapi.yaml). */
export type Schemas = components["schemas"];

// The CSRF token is derived from the session on the server and handed out
// by GET /api/v1/me. It lives only in this module's memory: never in
// browser storage, never in a URL.
let csrfToken = "";

/** Remembers the session's CSRF token for state-changing requests. */
export function setCsrfToken(token: string): void {
  csrfToken = token;
}

/** A failed API call: the error envelope's code and message, and the request ID support can look up. */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly requestId: string;

  constructor(status: number, code: string, message: string, requestId: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.requestId = requestId;
  }
}

/** Sends the browser to sign in, coming back to the current page afterwards. */
export function signInAgain(): void {
  const here = window.location.pathname + window.location.search;
  window.location.assign(`/signin?return_to=${encodeURIComponent(here)}`);
}

const safeMethods = new Set(["GET", "HEAD", "OPTIONS"]);

const session: Middleware = {
  onRequest({ request }) {
    if (!safeMethods.has(request.method)) {
      request.headers.set("X-CSRF-Token", csrfToken);
    }
    return request;
  },
};

/** The typed API client; requests carry the session cookie (same origin). */
export const client = createClient<paths>({
  // The page's own origin: the dashboard only ever talks to its server.
  baseUrl: globalThis.location.origin,
  credentials: "same-origin",
  // Looked up per call (not captured once), so tests can stub fetch.
  fetch: (request) => globalThis.fetch(request),
});
client.use(session);

interface Envelope {
  error?: { code?: string; message?: string; request_id?: string };
}

/** Builds an ApiError from a failed response and its parsed body, if any. */
export function apiError(response: Response, body: unknown): ApiError {
  const envelope = (typeof body === "object" && body !== null ? body : {}) as Envelope;
  const requestId = envelope.error?.request_id ?? response.headers.get("X-Request-ID") ?? "";
  const code = envelope.error?.code ?? `http_${response.status}`;
  const message =
    envelope.error?.message ?? (response.statusText || `The request failed (${response.status}).`);
  return new ApiError(response.status, code, message, requestId);
}

/** Reads a failed response's error envelope. */
export async function errorFromResponse(response: Response): Promise<ApiError> {
  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    // Not JSON (a proxy's error page): the status says enough.
  }
  return apiError(response, body);
}

export const networkError = () =>
  new ApiError(0, "network_error", "Nook could not be reached. Check your connection and try again.", "");

/**
 * Resolves an openapi-fetch call to its data, or throws an ApiError. A
 * 401 means the session ended: the browser signs in again and returns.
 */
export async function unwrap<T>(
  call: Promise<{ data?: T; error?: unknown; response: Response }>,
): Promise<T> {
  let result: { data?: T; error?: unknown; response: Response };
  try {
    result = await call;
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") throw e;
    throw networkError();
  }
  if (result.response.ok) return result.data as T;
  if (result.response.status === 401) signInAgain();
  throw apiError(result.response, result.error);
}

/** Whether error is the API's 404: the resource does not exist or the caller may not see it. */
export function isNotFound(error: unknown): boolean {
  return error instanceof ApiError && error.status === 404;
}
