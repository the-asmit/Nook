import { Outlet, useLocation } from "react-router";

import { auditWorkspaces } from "../../lib/adminPages";
import { useWorkspaces } from "../../lib/queries";
import { useSession, useTitle } from "../../lib/session";

/**
 * Instance administration; other users get an explanation, not the pages.
 * The audit log is the exception: workspace admins and owners read their
 * workspaces' entries there.
 */
export function AdminLayout() {
  const me = useSession();
  const { pathname } = useLocation();
  const workspaces = useWorkspaces();
  useTitle("Admin");
  const audit = pathname.replace(/\/$/, "") === "/admin/audit";
  if (
    audit &&
    !me.user.is_instance_admin &&
    (workspaces.isPending || auditWorkspaces(workspaces.items).length > 0)
  ) {
    return <Outlet />;
  }
  if (!me.user.is_instance_admin) {
    return (
      <div className="mx-auto max-w-md py-16 text-center">
        <p className="text-sm text-muted">Admin</p>
        <h1 className="mt-2 text-2xl font-semibold tracking-title text-fg">Instance administrators only</h1>
        <p className="mt-2 text-base text-secondary">
          These pages manage the whole Nook installation. Ask an instance administrator if you need something
          here.
        </p>
      </div>
    );
  }
  return <Outlet />;
}
