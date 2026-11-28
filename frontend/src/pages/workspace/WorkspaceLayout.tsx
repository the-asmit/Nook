import { Outlet, useOutletContext, useParams } from "react-router";

import type { Schemas } from "../../api/client";
import { ApiError } from "../../api/client";
import { PageHeader } from "../../components/Layout";
import { ErrorState, Loading } from "../../components/States";
import { TabNav } from "../../components/Tabs";
import { useWorkspace } from "../../lib/queries";
import { useTitle } from "../../lib/session";
import { NotFound } from "../NotFound";

export function useWorkspaceContext(): Schemas["Workspace"] {
  return useOutletContext<Schemas["Workspace"]>();
}

/** Workspace settings: general, members and invitations. */
export function WorkspaceLayout() {
  const { ws = "" } = useParams();
  const workspace = useWorkspace(ws);
  useTitle("Workspace", workspace.data?.name);
  if (workspace.isPending) return <Loading label="Loading the workspace" />;
  if (workspace.isError) {
    if (workspace.error instanceof ApiError && workspace.error.status === 404) {
      return <NotFound message="Workspace not found." />;
    }
    return <ErrorState error={workspace.error} onRetry={() => void workspace.refetch()} />;
  }
  const base = `/w/${ws}/settings`;
  return (
    <>
      <PageHeader
        title={workspace.data.name}
        description={
          <>
            <code className="text-xs">{workspace.data.slug}</code>
            {workspace.data.personal ? " - your personal workspace" : ""} - you are{" "}
            {workspace.data.role === "admin" ? "an" : "a"} {workspace.data.role}
          </>
        }
      />
      <TabNav
        label="Workspace sections"
        tabs={[
          { to: base, label: "General", end: true },
          { to: `${base}/members`, label: "Members" },
          { to: `${base}/invitations`, label: "Invitations" },
        ]}
      />
      <Outlet context={workspace.data} />
    </>
  );
}
