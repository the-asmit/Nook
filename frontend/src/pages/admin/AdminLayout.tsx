import { Outlet } from "react-router";

import { PageHeader } from "../../components/Layout";
import { TabNav } from "../../components/Tabs";
import { useSession, useTitle } from "../../lib/session";

/** Instance administration; other users get an explanation, not the pages. */
export function AdminLayout() {
  const me = useSession();
  useTitle("Admin");
  if (!me.user.is_instance_admin) {
    return (
      <div className="mx-auto max-w-md py-16 text-center">
        <p className="text-sm font-medium text-muted">Admin</p>
        <h1 className="mt-2 text-xl font-semibold">Instance administrators only</h1>
        <p className="mt-2 text-muted">
          These pages manage the whole Nook installation. Ask an instance administrator if you need something
          here.
        </p>
      </div>
    );
  }
  return (
    <>
      <PageHeader
        title="Admin"
        description="The Nook installation: worker nodes, users, quotas and the app database server."
      />
      <TabNav
        label="Admin sections"
        tabs={[
          { to: "/admin/nodes", label: "Nodes" },
          { to: "/admin/join-tokens", label: "Join tokens" },
          { to: "/admin/users", label: "Users" },
          { to: "/admin/quotas", label: "Quotas" },
          { to: "/admin/database", label: "App databases" },
        ]}
      />
      <Outlet />
    </>
  );
}
