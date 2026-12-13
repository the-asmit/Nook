import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { json, renderPage, stubFetch } from "../../test/render";
import { Tokens } from "../account/Tokens";
import { AdminSettings } from "./Settings";
import { Users } from "./Users";

const settings = {
  open_signup: false,
  require_two_factor: false,
  methods: [
    { method: "password", label: "Email and password" },
    { method: "oidc", label: "Acme SSO" },
  ],
};

describe("sign-in settings", () => {
  it("shows the configured methods and saves only the switches", async () => {
    const calls = stubFetch({
      "GET /api/v1/admin/settings": () => json(settings),
      "PUT /api/v1/admin/settings": () => json({ ...settings, open_signup: true }),
    });
    renderPage(<AdminSettings />);
    const methods = await screen.findByRole("list", { name: "Enabled sign-in methods" });
    expect(within(methods).getByText("Acme SSO")).toBeInTheDocument();
    await userEvent.click(screen.getByLabelText("Open sign-up"));
    await userEvent.click(screen.getByRole("button", { name: "Save settings" }));
    await waitFor(() => {
      expect(calls.some((c) => c.method === "PUT")).toBe(true);
    });
    const put = calls.find((c) => c.method === "PUT");
    expect(await put?.json()).toEqual({ open_signup: true, require_two_factor: false });
  });
});

describe("admin users", () => {
  it("says whether each password account has two-factor", async () => {
    const user = (email: string, methods: string[], twoFactor: boolean) => ({
      id: email,
      email,
      name: "",
      avatar_url: "",
      is_instance_admin: false,
      created_at: "2026-12-01T10:00:00Z",
      last_login_at: null,
      disabled_at: null,
      sign_in_methods: methods,
      two_factor: twoFactor,
    });
    stubFetch({
      "GET /api/v1/admin/users": () =>
        json({
          items: [
            user("on@nook.test", ["password"], true),
            user("off@nook.test", ["password", "google"], false),
            user("sso@nook.test", ["oidc"], false),
          ],
          next_cursor: null,
        }),
    });
    renderPage(<Users />);
    const row = async (email: string) => (await screen.findByText(email)).closest("tr") as HTMLElement;
    expect(within(await row("on@nook.test")).getByText("Two-factor on")).toBeInTheDocument();
    expect(within(await row("off@nook.test")).getByText("No two-factor")).toBeInTheDocument();
    expect(within(await row("sso@nook.test")).queryByText(/two-factor/i)).not.toBeInTheDocument();
  });
});

describe("API tokens", () => {
  it("keeps the section title when there are none", async () => {
    stubFetch({ "GET /api/v1/tokens": () => json({ items: [], next_cursor: null }) });
    renderPage(<Tokens />);
    expect(await screen.findByRole("heading", { name: "API tokens" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Create API token/ })).toBeInTheDocument();
  });
});
