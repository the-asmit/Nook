import { describe, expect, it } from "vitest";

import type { Schemas } from "../api/client";
import { methodList, methodName, qrPath, reauthURL, signedInRecently } from "./signin";

const info = (recent: boolean, until: string): Schemas["SignIn"] => ({
  methods: [],
  providers: [{ method: "oidc", label: "Acme SSO" }],
  passwords_enabled: true,
  two_factor: { enabled: false, recovery_codes: 0, required: false },
  recent_sign_in: recent,
  recent_until: until,
});

describe("sign-in helpers", () => {
  it("names methods, with the installation's own single sign-on label", () => {
    expect(methodName("github")).toBe("GitHub");
    expect(methodName("oidc")).toBe("Single sign-on");
    expect(methodName("oidc", info(true, "").providers)).toBe("Acme SSO");
    expect(methodList(["password", "google"])).toBe("Password, Google");
    expect(methodList([])).toBe("None");
  });

  it("sends people back to the page after signing in again", () => {
    expect(reauthURL("/account")).toBe("/signin?notice=reauth&return_to=%2Faccount");
  });

  it("treats the recent sign-in as over once its window has passed", () => {
    const now = Date.parse("2026-12-12T10:00:00Z");
    expect(signedInRecently(info(true, "2026-12-12T10:05:00Z"), now)).toBe(true);
    expect(signedInRecently(info(true, "2026-12-12T09:59:59Z"), now)).toBe(false);
    expect(signedInRecently(info(false, "2026-12-12T10:05:00Z"), now)).toBe(false);
  });

  it("draws a square for every dark module, inside the quiet zone", () => {
    expect(qrPath(["10", "01"], 4)).toBe("M4 4h1v1h-1zM5 5h1v1h-1z");
    expect(qrPath(["00"], 4)).toBe("");
  });
});
