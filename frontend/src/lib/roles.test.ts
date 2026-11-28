import { describe, expect, it } from "vitest";

import { assignableRoles } from "../pages/workspace/Members";
import { atLeast, can } from "./roles";

describe("roles", () => {
  it("orders owner over admin over member", () => {
    expect(atLeast("owner", "admin")).toBe(true);
    expect(atLeast("admin", "admin")).toBe(true);
    expect(atLeast("member", "admin")).toBe(false);
    expect(atLeast(undefined, "member")).toBe(false);
  });

  it("explains what a role may not do", () => {
    const secrets = can("member", "manageSecrets");
    expect(secrets.allowed).toBe(false);
    expect(secrets.reason).toContain("admins and owners");
    expect(can("admin", "deleteWorkspace").allowed).toBe(false);
    expect(can("owner", "deleteWorkspace").allowed).toBe(true);
  });

  it("lets only owners touch the owner role", () => {
    expect(assignableRoles("member", "member")).toEqual([]);
    expect(assignableRoles("admin", "member")).toEqual(["member", "admin"]);
    expect(assignableRoles("admin", "owner")).toEqual([]);
    expect(assignableRoles("owner", "member")).toEqual(["member", "admin", "owner"]);
  });
});
