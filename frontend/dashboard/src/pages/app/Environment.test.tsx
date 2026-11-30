import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { json, renderPage, stubFetch } from "../../test/render";
import { Environment, VariableDialog } from "./Environment";

const base = "/api/v1/workspaces/acme/apps/web/env";
const vars = {
  items: [
    { key: "LOG_LEVEL", value: "debug", secret: false, updated_at: "2026-11-27T10:00:00Z" },
    { key: "STRIPE_KEY", value: null, secret: true, updated_at: "2026-11-27T10:00:00Z" },
  ],
};
const context = (role: "member" | "admin") => ({
  ws: "acme",
  slug: "web",
  role,
  app: {},
  workspace: undefined,
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("Environment", () => {
  it("masks secrets: their value is never shown", async () => {
    stubFetch({ [`GET ${base}`]: () => json(vars) });
    renderPage(<Environment />, { outlet: context("admin") });
    const secretRow = (await screen.findByText("STRIPE_KEY", { selector: "code" })).closest("tr");
    if (!secretRow) throw new Error("no row");
    expect(within(secretRow).getByLabelText("Hidden value")).toHaveTextContent("••••••••");
    expect(within(secretRow).getByText("secret")).toBeInTheDocument();
    expect(screen.getByText("debug")).toBeInTheDocument();
  });

  it("lets members edit plain variables but not secrets", async () => {
    stubFetch({ [`GET ${base}`]: () => json(vars) });
    renderPage(<Environment />, { outlet: context("member") });
    await screen.findByText("STRIPE_KEY", { selector: "code" });
    expect(
      screen.getByText(/Only workspace admins and owners can set, change or remove secrets/),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Edit STRIPE_KEY" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Remove STRIPE_KEY" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Edit LOG_LEVEL" })).toBeEnabled();
  });

  it("shows the deployment a change creates", async () => {
    const user = userEvent.setup();
    const calls = stubFetch({
      [`GET ${base}`]: () => json(vars),
      [`PUT ${base}`]: () =>
        json({ items: vars.items, deployment: { number: 7, status: "queued", kind: "config" } }),
      "GET /api/v1/workspaces/acme/apps/web/deployments": () => json({ items: [], next_cursor: null }),
      "GET /api/v1/workspaces/acme/apps/web": () => json({}),
    });
    renderPage(<Environment />, { outlet: context("admin") });
    await user.click(await screen.findByRole("button", { name: "Add variable" }));
    await user.type(screen.getByLabelText("Name"), "FEATURE_X");
    await user.type(screen.getByLabelText("Value"), "on");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText(/Deployment #7 releases the change/)).toBeInTheDocument();
    const put = calls.find((c) => c.method === "PUT");
    expect(await put?.json()).toEqual({ vars: { FEATURE_X: "on" }, secret: false });
    expect(put?.headers.get("X-CSRF-Token")).not.toBeNull();
  });
});

describe("VariableDialog", () => {
  it("never pre-fills a secret and masks the new value", () => {
    renderPage(
      <VariableDialog
        editing={{
          mode: "edit",
          variable: { key: "STRIPE_KEY", value: null, secret: true, updated_at: "2026-11-27T10:00:00Z" },
        }}
        role="admin"
        onSave={vi.fn()}
        onClose={vi.fn()}
      />,
    );
    const value = screen.getByLabelText("Value");
    expect(value).toHaveAttribute("type", "password");
    expect(value).toHaveValue("");
    expect(screen.getByLabelText("Secret")).toBeChecked();
  });

  it("does not let a member mark a variable secret", () => {
    renderPage(<VariableDialog editing={{ mode: "add" }} role="member" onSave={vi.fn()} onClose={vi.fn()} />);
    expect(screen.getByLabelText("Secret")).toBeDisabled();
    expect(screen.getByLabelText("Value")).toHaveAttribute("type", "text");
  });

  it("rejects reserved names before sending anything", async () => {
    const user = userEvent.setup();
    const onSave = vi.fn();
    renderPage(<VariableDialog editing={{ mode: "add" }} role="admin" onSave={onSave} onClose={vi.fn()} />);
    await user.type(screen.getByLabelText("Name"), "NOOK_APP");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByText(/reserved/)).toBeInTheDocument();
    expect(onSave).not.toHaveBeenCalled();
  });
});
