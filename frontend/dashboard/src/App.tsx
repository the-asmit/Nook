import { ErrorState, SkeletonPanel, ToastProvider } from "@nook/ui";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createBrowserRouter, Navigate, Outlet, RouterProvider } from "react-router";

import { ApiError } from "./api/client";
import { Shell } from "./components/shell/Shell";
import { loadAdminPages } from "./lib/lazyPages";
import { useMe, useWorkspaces } from "./lib/queries";
import { SessionProvider } from "./lib/session";
import { AdminLayout } from "./pages/admin/AdminLayout";
import { Account } from "./pages/Account";
import { Access } from "./pages/app/Access";
import { AppLayout } from "./pages/app/AppLayout";
import { Database } from "./pages/app/Database";
import { DeploymentDetail } from "./pages/app/DeploymentDetail";
import { Deployments } from "./pages/app/Deployments";
import { Environment } from "./pages/app/Environment";
import { Logs } from "./pages/app/Logs";
import { Overview } from "./pages/app/Overview";
import { AppSettings } from "./pages/app/Settings";
import { AppsList } from "./pages/AppsList";
import { NotFound } from "./pages/NotFound";
import { RequiredTwoFactor } from "./pages/RequiredTwoFactor";
import { Databases } from "./pages/workspace/Databases";
import { Members } from "./pages/workspace/Members";
import { WorkspaceSettings } from "./pages/workspace/Settings";
import { WorkspaceLayout } from "./pages/workspace/WorkspaceLayout";

/** Loads the signed-in user before anything else renders. */
function Root() {
  const me = useMe();
  if (me.isPending) return <SkeletonPanel label="Loading Nook" />;
  if (me.isError) {
    return (
      <div className="mx-auto max-w-xl p-8">
        <ErrorState error={me.error} onRetry={() => void me.refetch()} />
      </div>
    );
  }
  return (
    <SessionProvider me={me.data}>
      {me.data.two_factor_setup_required ? <RequiredTwoFactor /> : <Outlet />}
    </SessionProvider>
  );
}

/** "/" opens the personal workspace (or the first one). */
function Home() {
  const workspaces = useWorkspaces();
  if (workspaces.isPending) return <SkeletonPanel label="Loading" />;
  if (workspaces.isError)
    return <ErrorState error={workspaces.error} onRetry={() => void workspaces.refetch()} />;
  const target = workspaces.items.find((w) => w.personal) ?? workspaces.items[0];
  if (!target) return <NotFound message="You are not a member of any workspace" />;
  return <Navigate to={`/w/${target.slug}`} replace />;
}

const admin = loadAdminPages;

const router = createBrowserRouter([
  {
    element: <Root />,
    children: [
      {
        element: <Shell />,
        hydrateFallbackElement: <SkeletonPanel label="Loading Nook" />,
        children: [
          { index: true, element: <Home /> },
          { path: "w/:ws", element: <AppsList /> },
          {
            path: "w/:ws/apps/:app",
            element: <AppLayout />,
            children: [
              { index: true, element: <Overview /> },
              { path: "deployments", element: <Deployments /> },
              { path: "deployments/:number", element: <DeploymentDetail /> },
              { path: "logs", element: <Logs /> },
              { path: "environment", element: <Environment /> },
              { path: "access", element: <Access /> },
              { path: "database", element: <Database /> },
              { path: "settings", element: <AppSettings /> },
            ],
          },
          {
            path: "w/:ws",
            element: <WorkspaceLayout />,
            children: [
              { path: "members", element: <Members /> },
              { path: "databases", element: <Databases /> },
              { path: "settings", element: <WorkspaceSettings /> },
            ],
          },
          { path: "account", element: <Account /> },
          // Where a setup-limited session is sent; with a full session it is the account page.
          { path: "account/two-factor", element: <Navigate to="/account" replace /> },
          {
            path: "admin",
            element: <AdminLayout />,
            children: [
              { index: true, lazy: async () => ({ Component: (await admin()).AdminOverview }) },
              { path: "nodes", lazy: async () => ({ Component: (await admin()).Nodes }) },
              { path: "join-tokens", lazy: async () => ({ Component: (await admin()).JoinTokens }) },
              { path: "users", lazy: async () => ({ Component: (await admin()).Users }) },
              { path: "audit", lazy: async () => ({ Component: (await admin()).AuditLog }) },
              { path: "quotas", lazy: async () => ({ Component: (await admin()).Quotas }) },
              { path: "database", lazy: async () => ({ Component: (await admin()).AdminDatabase }) },
              { path: "settings", lazy: async () => ({ Component: (await admin()).AdminSettings }) },
            ],
          },
          { path: "*", element: <NotFound /> },
        ],
      },
    ],
  },
]);

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Client errors (404, 403) do not get better by retrying.
      retry: (failures, error) =>
        failures < 2 && (!(error instanceof ApiError) || error.status === 0 || error.status >= 500),
      staleTime: 5000,
    },
  },
});

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <RouterProvider router={router} />
      </ToastProvider>
    </QueryClientProvider>
  );
}
