import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { json, renderPage, stubFetch } from "../../test/render";
import { Access } from "./Access";
import { AppSettings } from "./Settings";

const app = {
  id: "01a20000-0000-7000-8000-000000000002",
  slug: "web",
  name: "web",
  port: 8080,
  health_check_path: "/healthz",
  memory_mb: 256,
  cpu_millicores: 500,
  startup_timeout_seconds: 60,
  sleep_after: "15m",
  deployments: 3,
  created_at: "2026-11-27T10:00:00Z",
};
const context = (role: "member" | "admin") => ({ ws: "acme", slug: "web", role, app, workspace: undefined });

describe("role-gated actions", () => {
  it("disables deleting an app for members, with the reason", () => {
    renderPage(<AppSettings />, { outlet: context("member") });
    expect(screen.getByRole("button", { name: "Delete app" })).toBeDisabled();
    expect(screen.getByText("Only workspace admins and owners can delete apps.")).toBeInTheDocument();
  });

  it("lets admins delete an app", () => {
    renderPage(<AppSettings />, { outlet: context("admin") });
    expect(screen.getByRole("button", { name: "Delete app" })).toBeEnabled();
    expect(screen.queryByText("Only workspace admins and owners can delete apps.")).not.toBeInTheDocument();
  });

  it("shows members the access policy without letting them change it", async () => {
    stubFetch({
      "GET /api/v1/workspaces/acme/apps/web/access": () =>
        json({
          mode: "workspace",
          effective: "workspace",
          public_allowed: false,
          grants: [{ email: "x@partner.test", created_at: "2026-11-27T10:00:00Z" }],
        }),
    });
    renderPage(<Access />, { outlet: context("member") });
    expect(await screen.findByRole("radio", { name: "Workspace" })).toBeChecked();
    for (const radio of screen.getAllByRole("radio")) expect(radio).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Grant access" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Revoke/ })).not.toBeInTheDocument();
    expect(screen.getByText("x@partner.test")).toBeInTheDocument();
  });

  it("offers public access only where the installation allows it", async () => {
    stubFetch({
      "GET /api/v1/workspaces/acme/apps/web/access": () =>
        json({ mode: "workspace", effective: "workspace", public_allowed: false, grants: [] }),
    });
    renderPage(<Access />, { outlet: context("admin") });
    expect(await screen.findByRole("radio", { name: "Public" })).toBeDisabled();
    expect(screen.getByRole("radio", { name: "Restricted" })).toBeEnabled();
    expect(screen.getByText("This Nook installation does not allow public apps.")).toBeInTheDocument();
  });

  it("shows a new access mode at once and rolls it back when the server refuses", async () => {
    const user = userEvent.setup();
    let release: (r: Response) => void = () => undefined;
    stubFetch({
      "GET /api/v1/workspaces/acme/apps/web/access": () =>
        json({ mode: "workspace", effective: "workspace", public_allowed: false, grants: [] }),
      "PUT /api/v1/workspaces/acme/apps/web/access": () =>
        new Promise<Response>((resolve) => {
          release = resolve;
        }),
    });
    renderPage(<Access />, { outlet: context("admin") });
    await user.click(await screen.findByRole("radio", { name: "Restricted" }));
    await waitFor(() => {
      expect(screen.getByRole("radio", { name: "Restricted" })).toBeChecked();
    });
    release(json({ error: { code: "forbidden", message: "not allowed", request_id: "req-7" } }, 403));
    expect(await screen.findByText(/not allowed/)).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Workspace" })).toBeChecked();
  });
});
