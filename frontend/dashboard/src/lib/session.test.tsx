import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { json, renderPage, stubFetch } from "../test/render";
import { useSignOut } from "./session";

function SignOutButton() {
  const signOut = useSignOut();
  return (
    <>
      <button
        type="button"
        onClick={() => {
          signOut.mutate();
        }}
      >
        Sign out
      </button>
      {signOut.isError ? <p role="alert">{signOut.error.message}</p> : null}
    </>
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("signing out", () => {
  it("leaves only after the server ends the session, and says so when it cannot", async () => {
    const assign = vi.fn();
    vi.stubGlobal("location", { assign });
    let up = false;
    const calls = stubFetch({
      "POST /api/v1/auth/logout": () =>
        up
          ? new Response(null, { status: 204 })
          : json({ error: { code: "internal", message: "internal server error", request_id: "r" } }, 500),
    });
    renderPage(<SignOutButton />);
    await userEvent.click(screen.getByRole("button", { name: "Sign out" }));
    expect(await screen.findByRole("alert", {}, { timeout: 5000 })).toHaveTextContent(
      "internal server error",
    );
    // Retried twice before giving up, and never left the dashboard.
    expect(calls.filter((c) => c.url.endsWith("/logout"))).toHaveLength(3);
    expect(assign).not.toHaveBeenCalled();

    up = true;
    await userEvent.click(screen.getByRole("button", { name: "Sign out" }));
    await waitFor(() => {
      expect(assign).toHaveBeenCalledWith("/signed-out");
    });
  });

  it("treats a session that already ended as signed out", async () => {
    const assign = vi.fn();
    vi.stubGlobal("location", { assign });
    stubFetch({
      "POST /api/v1/auth/logout": () =>
        json({ error: { code: "unauthenticated", message: "sign in", request_id: "r" } }, 401),
    });
    renderPage(<SignOutButton />);
    await userEvent.click(screen.getByRole("button", { name: "Sign out" }));
    await waitFor(() => {
      expect(assign).toHaveBeenCalledWith("/signed-out");
    });
  });
});
