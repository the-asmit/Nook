import { ErrorState, SkeletonPanel } from "@nook/ui";
import { Outlet, useOutletContext, useParams } from "react-router";

import type { Schemas } from "../../api/client";
import { ApiError } from "../../api/client";
import { useWorkspace } from "../../lib/queries";
import { NotFound } from "../NotFound";

/** The workspace the current page belongs to, loaded by WorkspaceLayout. */
export function useWorkspaceContext(): Schemas["Workspace"] {
  return useOutletContext<Schemas["Workspace"]>();
}

/** Loads the workspace for its pages (members, databases, settings). */
export function WorkspaceLayout() {
  const { ws = "" } = useParams();
  const workspace = useWorkspace(ws);
  if (workspace.isPending) return <SkeletonPanel label="Loading the workspace" />;
  if (workspace.isError) {
    if (workspace.error instanceof ApiError && workspace.error.status === 404) {
      return <NotFound message="Workspace not found" />;
    }
    return <ErrorState error={workspace.error} onRetry={() => void workspace.refetch()} />;
  }
  return <Outlet context={workspace.data} />;
}
