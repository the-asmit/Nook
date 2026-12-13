import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { Schemas } from "../../api/client";
import { alice, json, renderPage, stubFetch } from "../../test/render";
import { RequiredTwoFactor } from "../RequiredTwoFactor";
import { SignInMethods } from "./SignInMethods";
import { TwoFactorPanel } from "./TwoFactorPanel";

const password: Schemas["SignInMethod"] = {
  id: "",
  method: "password",
  email: "alice@nook.test",
  linked_at: "2026-12-01T10:00:00Z",
  last_used_at: "2026-12-12T09:00:00Z",
};
const google: Schemas["SignInMethod"] = {
  id: "01a20000-0000-7000-8000-0000000000aa",
  method: "google",
  email: "alice@gmail.test",
  linked_at: "2026-12-02T10:00:00Z",
  last_used_at: null,
};

function info(methods: Schemas["SignInMethod"][], extra: Partial<Schemas["SignIn"]> = {}): Schemas["SignIn"] {
  return {
    methods,
    providers: [
      { method: "google", label: "Google" },
      { method: "oidc", label: "Acme SSO" },
    ],
    passwords_enabled: true,
    two_factor: { enabled: false, recovery_codes: 0, required: false },
    recent_sign_in: true,
    recent_until: "2026-12-12T10:10:00Z",
    ...extra,
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("sign-in methods", () => {
  it("never offers to remove the only way to sign in", () => {
    renderPage(<SignInMethods info={info([password])} email="alice@nook.test" recent />);
    expect(screen.getByRole("button", { name: "Remove Email and password" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Change password" })).toBeEnabled();
    // Providers not linked yet can be; the password exists already.
    expect(screen.getByRole("button", { name: "Link Google" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Link Acme SSO" })).toBeEnabled();
    expect(screen.queryByRole("button", { name: "Add a password" })).not.toBeInTheDocument();
  });

  it("asks for a recent sign-in only when linking or unlinking is tried", async () => {
    renderPage(<SignInMethods info={info([password, google])} email="alice@nook.test" recent={false} />);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Change password" })).toBeEnabled();
    await userEvent.click(screen.getByRole("button", { name: "Unlink Google" }));
    const dialog = await screen.findByRole("dialog", { name: "Sign in again to continue" });
    expect(within(dialog).getByRole("link", { name: "Sign in again" })).toHaveAttribute(
      "href",
      expect.stringContaining("notice=reauth"),
    );
    expect(screen.queryByRole("dialog", { name: "Unlink Google?" })).not.toBeInTheDocument();
  });

  it("unlinks a provider after confirming", async () => {
    const calls = stubFetch({
      [`DELETE /api/v1/me/sign-in/methods/${google.id}`]: () => new Response(null, { status: 204 }),
      "GET /api/v1/me/sign-in": () => json(info([password])),
    });
    renderPage(<SignInMethods info={info([password, google])} email="alice@nook.test" recent />);
    await userEvent.click(screen.getByRole("button", { name: "Unlink Google" }));
    const dialog = await screen.findByRole("dialog", { name: "Unlink Google?" });
    expect(within(dialog).getByText(/alice@gmail.test/)).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole("button", { name: "Unlink" }));
    await waitFor(() => {
      expect(calls.some((c) => c.method === "DELETE")).toBe(true);
    });
  });

  it("links by sending the browser to the provider the API names", async () => {
    const assign = vi.fn();
    vi.stubGlobal("location", { assign });
    stubFetch({
      "POST /api/v1/me/sign-in/link/google": () =>
        json({ redirect_url: "https://accounts.google.test/o?x=1" }),
    });
    renderPage(<SignInMethods info={info([password])} email="alice@nook.test" recent />);
    await userEvent.click(screen.getByRole("button", { name: "Link Google" }));
    await waitFor(() => {
      expect(assign).toHaveBeenCalledWith("https://accounts.google.test/o?x=1");
    });
  });
});

describe("two-factor", () => {
  it("cannot be turned off while the installation requires it", () => {
    renderPage(
      <TwoFactorPanel
        info={info([password], { two_factor: { enabled: true, recovery_codes: 2, required: true } })}
        recent
      />,
    );
    expect(screen.getByRole("button", { name: "Turn off" })).toBeDisabled();
    expect(screen.getByText("2 left")).toBeInTheDocument();
  });

  it("needs a password first", () => {
    renderPage(<TwoFactorPanel info={info([google])} recent />);
    expect(screen.getByText(/Add a password first/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Set up two-factor" })).not.toBeInTheDocument();
  });

  it("is set up from the QR code to the recovery codes on the required screen", async () => {
    const calls = stubFetch({
      "POST /api/v1/me/two-factor/setup": () =>
        json({ key: "JBSWY3DPEHPK3PXP", uri: "otpauth://totp/Nook:alice", qr: ["101", "010", "101"] }),
      "POST /api/v1/me/two-factor/enable": () =>
        json({ recovery_codes: ["AAAA-BBBB-CCCC-DDDD", "EEEE-FFFF-GGGG-HHHH"] }),
    });
    renderPage(<RequiredTwoFactor />, {
      me: { ...alice, sign_in_method: "password", two_factor_setup_required: true },
    });
    await userEvent.click(screen.getByRole("button", { name: "Set up two-factor" }));
    expect(
      await screen.findByRole("img", { name: "QR code for your authenticator app" }),
    ).toBeInTheDocument();
    expect(screen.getByText("JBSW Y3DP EHPK 3PXP")).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText("Code from the app"), "123 456");
    await userEvent.click(screen.getByRole("button", { name: "Turn on two-factor" }));
    expect(await screen.findByText("AAAA-BBBB-CCCC-DDDD")).toBeInTheDocument();
    const enable = calls.find((c) => c.url.endsWith("/enable"));
    expect(await enable?.json()).toEqual({ code: "123456" });
    expect(screen.getByRole("button", { name: "Continue to Nook" })).toBeInTheDocument();
  });
});
