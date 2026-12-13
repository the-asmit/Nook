import { describe, expect, it } from "vitest";

import { startedBy } from "./starter";

describe("startedBy", () => {
  it("names the person, or Nook with its reason", () => {
    expect(startedBy({ created_by: "ada@nook.test", nook_cause: "database_password" })).toBe("ada@nook.test");
    expect(startedBy({ created_by: null, nook_cause: "database_moved" })).toBe("Nook, database moved");
    expect(startedBy({ created_by: null, nook_cause: "" })).toBe("Not recorded");
  });
});
