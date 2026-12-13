import { ToastProvider } from "@nook/ui";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render } from "@testing-library/react";
import type { ReactElement } from "react";
import { createMemoryRouter, Outlet, RouterProvider } from "react-router";

import type { Schemas } from "../api/client";
import { SessionProvider } from "../lib/session";

export const alice: Schemas["Me"] = {
  user: {
    id: "01a20000-0000-7000-8000-000000000001",
    email: "alice@nook.test",
    name: "Alice",
    avatar_url: "",
    is_instance_admin: true,
    created_at: "2026-11-01T10:00:00Z",
    last_login_at: "2026-11-27T10:00:00Z",
  },
  auth_method: "session",
  csrf_token: "csrf-token",
  sign_in_method: "oidc",
  two_factor_setup_required: false,
};

/**
 * Renders ui inside the providers the pages use; outlet is what an
 * enclosing layout would pass through <Outlet context>.
 */
export function renderPage(
  ui: ReactElement,
  {
    outlet,
    me = alice,
    path = "/",
    url = "/",
  }: { outlet?: unknown; me?: Schemas["Me"]; path?: string; url?: string } = {},
) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  // path is the route pattern (for params such as :ws), url where the router starts.
  const router = createMemoryRouter(
    [{ path, element: <Outlet context={outlet} />, children: [{ index: true, element: ui }] }],
    { initialEntries: [url] },
  );
  return render(
    <QueryClientProvider client={queryClient}>
      <SessionProvider me={me}>
        <ToastProvider>
          <RouterProvider router={router} />
        </ToastProvider>
      </SessionProvider>
    </QueryClientProvider>,
  );
}

/** A fetch stub answering by method and path; unknown requests fail the test. */
export function stubFetch(routes: Record<string, (request: Request) => Response | Promise<Response>>) {
  const calls: Request[] = [];
  const fn = async (input: RequestInfo | URL, init?: RequestInit) => {
    const request =
      input instanceof Request ? input : new Request(new URL(String(input), "http://localhost"), init);
    calls.push(request);
    const key = `${request.method} ${new URL(request.url).pathname}`;
    const handler = routes[key];
    if (!handler) throw new Error(`unexpected request: ${key}`);
    return handler(request);
  };
  globalThis.fetch = fn;
  return calls;
}

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "X-Request-ID": "req-123" },
  });
}
