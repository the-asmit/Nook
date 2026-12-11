import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { alice, json, renderPage, stubFetch } from "../../test/render";
import { RootWarning, RunAsRootPanel } from "./RunAsRoot";

const app = (allowed: boolean) => ({
  id: "a",
  slug: "web",
  name: "web",
  port: 8080,
  health_check_path: "/healthz",
  memory_mb: 64,
  cpu_millicores: 250,
  deployments: 1,
  run_as_root_allowed: allowed,
  created_at: "2026-11-27T10:00:00Z",
});

describe("run as root", () => {
  it("lets an instance admin allow it, after confirming", async () => {
    const calls = stubFetch({
      "PUT /api/v1/admin/workspaces/acme/apps/web/run-as-root": () => json(app(true)),
    });
    renderPage(<RunAsRootPanel ws="acme" app={app(false)} />);
    await userEvent.click(screen.getByRole("button", { name: "Allow root" }));
    const dialog = screen.getByRole("dialog", { name: "Allow web to run as root?" });
    expect(dialog).toHaveTextContent("The change is audited");
    await userEvent.click(within(dialog).getByRole("button", { name: "Allow root" }));
    expect(await screen.findByText("Root is allowed from the next release")).toBeInTheDocument();
    const put = calls.find((r) => r.method === "PUT");
    expect(put).toBeDefined();
    expect(await put?.json()).toEqual({ allowed: true });
  });

  it("shows everyone else that only instance admins change it", () => {
    renderPage(<RunAsRootPanel ws="acme" app={app(false)} />, {
      me: { ...alice, user: { ...alice.user, is_instance_admin: false } },
    });
    expect(screen.getByRole("button", { name: "Allow root" })).toBeDisabled();
    expect(screen.getByText("Only instance admins change this")).toBeInTheDocument();
  });

  it("warns on the app page only while root is allowed", () => {
    const allowed = renderPage(<RootWarning app={app(true)} />);
    expect(screen.getByText(/This app may run as root/)).toBeInTheDocument();
    allowed.unmount();
    renderPage(<RootWarning app={app(false)} />);
    expect(screen.queryByText(/This app may run as root/)).toBeNull();
  });
});
