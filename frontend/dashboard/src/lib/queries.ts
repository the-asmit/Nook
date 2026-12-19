import { type QueryKey, useInfiniteQuery, useQuery } from "@tanstack/react-query";

import { client, type Schemas, setCsrfToken, unwrap } from "../api/client";

/** A page of a list endpoint. */
interface Page<T> {
  items?: T[];
  next_cursor?: string | null;
}

/** Pages through a list endpoint; items is everything loaded so far. */
export function usePaged<T>(
  key: QueryKey,
  fetchPage: (cursor: string | undefined) => Promise<Page<T>>,
  options: { enabled?: boolean; refetchInterval?: number | false } = {},
) {
  const query = useInfiniteQuery({
    queryKey: key,
    queryFn: ({ pageParam }) => fetchPage(pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.next_cursor ?? undefined,
    ...options,
  });
  const items = query.data?.pages.flatMap((p) => p.items ?? []) ?? [];
  return { ...query, items };
}

export type PagedQuery = ReturnType<typeof usePaged>;

export const keys = {
  me: ["me"] as const,
  workspaces: ["workspaces"] as const,
  workspace: (ws: string) => ["ws", ws] as const,
  apps: (ws: string) => ["ws", ws, "apps"] as const,
  app: (ws: string, app: string) => ["ws", ws, "app", app] as const,
  deployments: (ws: string, app: string) => ["ws", ws, "app", app, "deployments"] as const,
  deployment: (ws: string, app: string, n: number) => ["ws", ws, "app", app, "deployment", n] as const,
  env: (ws: string, app: string) => ["ws", ws, "app", app, "env"] as const,
  access: (ws: string, app: string) => ["ws", ws, "app", app, "access"] as const,
  database: (ws: string, app: string) => ["ws", ws, "app", app, "database"] as const,
  members: (ws: string) => ["ws", ws, "members"] as const,
  invitations: (ws: string) => ["ws", ws, "invitations"] as const,
  databases: (ws: string) => ["ws", ws, "databases"] as const,
  workspaceUsage: (ws: string) => ["ws", ws, "usage"] as const,
  tokens: ["tokens"] as const,
  signIn: ["me", "sign-in"] as const,
  settings: ["admin", "settings"] as const,
  nodes: ["admin", "nodes"] as const,
  joinTokens: ["admin", "join-tokens"] as const,
  users: ["admin", "users"] as const,
  quota: (ws: string) => ["admin", "quota", ws] as const,
  dbStatus: ["admin", "database"] as const,
  overview: ["admin", "overview"] as const,
  usage: ["admin", "workspaces"] as const,
  audit: (scope: string, filters: object) => ["audit", scope, filters] as const,
};

const pageSize = 100;

/** The signed-in user; also hands its CSRF token to the API client. */
export function useMe() {
  return useQuery({
    queryKey: keys.me,
    queryFn: async () => {
      const me = await unwrap(client.GET("/api/v1/me"));
      setCsrfToken(me.csrf_token ?? "");
      return me;
    },
    staleTime: Infinity,
    retry: 1,
  });
}

export function useWorkspaces() {
  return usePaged<Schemas["Workspace"]>(keys.workspaces, (cursor) =>
    unwrap(client.GET("/api/v1/workspaces", { params: { query: { limit: pageSize, cursor } } })),
  );
}

export function useWorkspace(ws: string) {
  return useQuery({
    queryKey: keys.workspace(ws),
    queryFn: () => unwrap(client.GET("/api/v1/workspaces/{slug}", { params: { path: { slug: ws } } })),
  });
}

/** How often a view refreshes: quickly while something is changing. */
export const poll = { changing: 2000, steady: 15000 } as const;

/** What the workspace uses against its quota (any member). */
export function useWorkspaceUsage(ws: string) {
  return useQuery({
    queryKey: keys.workspaceUsage(ws),
    queryFn: () => unwrap(client.GET("/api/v1/workspaces/{slug}/usage", { params: { path: { slug: ws } } })),
    refetchInterval: poll.steady,
  });
}

const changingHealth = new Set<Schemas["AppHealth"]>(["starting", "waking", "unhealthy"]);
const changingDeployments = new Set<Schemas["DeploymentStatus"]>([
  "pending",
  "uploading",
  "queued",
  "building",
  "deploying",
]);

export function useApps(ws: string) {
  const query = usePaged<Schemas["AppListItem"]>(
    keys.apps(ws),
    (cursor) =>
      unwrap(
        client.GET("/api/v1/workspaces/{slug}/apps", {
          params: { path: { slug: ws }, query: { limit: pageSize, cursor } },
        }),
      ),
    { refetchInterval: poll.steady },
  );
  return query;
}

/** Whether an app is in a state that changes on its own soon. */
export function appChanging(app: Schemas["AppListItem"] | undefined): boolean {
  if (!app) return false;
  return (
    changingHealth.has(app.health) ||
    (app.latest_deployment !== null && deploymentChanging(app.latest_deployment, app))
  );
}

export function useApp(ws: string, app: string) {
  return useQuery({
    queryKey: keys.app(ws, app),
    queryFn: () =>
      unwrap(client.GET("/api/v1/workspaces/{slug}/apps/{app}", { params: { path: { slug: ws, app } } })),
    refetchInterval: (q) =>
      q.state.data && changingHealth.has(q.state.data.health) ? poll.changing : poll.steady,
  });
}

export function useDeployments(ws: string, app: string) {
  return usePaged<Schemas["Deployment"]>(
    keys.deployments(ws, app),
    (cursor) =>
      unwrap(
        client.GET("/api/v1/workspaces/{slug}/apps/{app}/deployments", {
          params: { path: { slug: ws, app }, query: { limit: 20, cursor } },
        }),
      ),
    { refetchInterval: poll.steady },
  );
}

/**
 * Whether a deployment is still on its way (its log and status change).
 * Built is the moment before it is released; it only lasts while the app
 * is stopped, or when a newer deployment is already live.
 */
export function deploymentChanging(
  d: { number: number; status: Schemas["DeploymentStatus"] },
  app: { desired_state?: Schemas["App"]["desired_state"]; live_deployment: number | null },
): boolean {
  if (d.status === "built") {
    return app.desired_state !== "stopped" && d.number > (app.live_deployment ?? 0);
  }
  return changingDeployments.has(d.status);
}
