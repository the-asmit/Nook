import { Outlet } from "react-router";

import { useSession, useTitle } from "../../lib/session";

/** Instance administration; other users get an explanation, not the pages. */
export function AdminLayout() {
  const me = useSession();
  useTitle("Admin");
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
