import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createBrowserRouter, Navigate, Outlet, RouterProvider } from "react-router";

import { ApiError } from "./api/client";
import { Shell } from "./components/Shell";
import { ErrorState, Loading } from "./components/States";
import { ToastProvider } from "./components/Toast";
import { useMe, useWorkspaces } from "./lib/queries";
import { SessionProvider } from "./lib/session";
import { AdminLayout } from "./pages/admin/AdminLayout";
import { AdminDatabase } from "./pages/admin/Database";
import { JoinTokens } from "./pages/admin/JoinTokens";
import { Nodes } from "./pages/admin/Nodes";
import { Quotas } from "./pages/admin/Quotas";
import { Users } from "./pages/admin/Users";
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
import { Invitations } from "./pages/workspace/Invitations";
import { Members } from "./pages/workspace/Members";
import { WorkspaceGeneral } from "./pages/workspace/General";
import { WorkspaceLayout } from "./pages/workspace/WorkspaceLayout";

/** Loads the signed-in user before anything else renders. */
function Root() {
  const me = useMe();
  if (me.isPending) return <Loading label="Loading Nook" />;
  if (me.isError) {
    return (
      <div className="mx-auto max-w-xl p-8">
        <ErrorState error={me.error} onRetry={() => void me.refetch()} />
      </div>
    );
  }
  return (
    <SessionProvider me={me.data}>
      <Outlet />
    </SessionProvider>
  );
}

/** "/" opens the personal workspace (or the first one). */
function Home() {
  const workspaces = useWorkspaces();
  if (workspaces.isPending) return <Loading />;
  if (workspaces.isError)
    return <ErrorState error={workspaces.error} onRetry={() => void workspaces.refetch()} />;
  const target = workspaces.items.find((w) => w.personal) ?? workspaces.items[0];
  if (!target) return <NotFound message="You are not a member of any workspace." />;
  return <Navigate to={`/w/${target.slug}`} replace />;
}

const router = createBrowserRouter([
  {
    element: <Root />,
    children: [
      {
        element: <Shell />,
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
            path: "w/:ws/settings",
            element: <WorkspaceLayout />,
            children: [
              { index: true, element: <WorkspaceGeneral /> },
              { path: "members", element: <Members /> },
              { path: "invitations", element: <Invitations /> },
            ],
          },
          { path: "account", element: <Account /> },
          {
            path: "admin",
            element: <AdminLayout />,
            children: [
              { index: true, element: <Navigate to="nodes" replace /> },
              { path: "nodes", element: <Nodes /> },
              { path: "join-tokens", element: <JoinTokens /> },
              { path: "users", element: <Users /> },
              { path: "quotas", element: <Quotas /> },
              { path: "database", element: <AdminDatabase /> },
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
