import { describe, expect, it } from "vitest";

import type { Schemas } from "../../api/client";
import { tokenExpiry } from "./Tokens";

const now = Date.parse("2026-11-01T00:00:00Z");
const token = (expires_at: string | null): Schemas["Token"] => ({
  id: "t",
  name: "ci",
  prefix: "nook_pat_ab",
  created_at: "2026-10-01T00:00:00Z",
  last_used_at: null,
  expires_at,
});

describe("tokenExpiry", () => {
  it("flags tokens that never expire", () => {
    expect(tokenExpiry(token(null), now)).toMatchObject({ label: "Never expires", tone: "warn" });
  });
  it("warns in the last week and marks expired tokens", () => {
    expect(tokenExpiry(token("2026-11-04T00:00:00Z"), now)).toMatchObject({
      label: "Expires in 3 days",
      tone: "warn",
    });
    expect(tokenExpiry(token("2027-01-30T00:00:00Z"), now)).toMatchObject({
      label: "Expires in 3 months",
      tone: "ok",
    });
    // A month away counts days, never "next mo.".
    expect(tokenExpiry(token("2026-12-01T00:00:00Z"), now)).toMatchObject({ label: "Expires in 30 days" });
    expect(tokenExpiry(token("2026-10-30T00:00:00Z"), now)).toMatchObject({ label: "Expired", tone: "off" });
  });
});
