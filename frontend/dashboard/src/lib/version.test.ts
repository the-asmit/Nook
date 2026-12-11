import { describe, expect, it } from "vitest";

import { versionLabel } from "./version";

describe("versionLabel", () => {
  it("names a release by its version and short commit", () => {
    expect(versionLabel({ version: "v1.2.0", commit: "ff05225e1b2c3d4e", release: true })).toBe(
      "Version v1.2.0 (ff05225)",
    );
  });

  it("calls anything else a dev build", () => {
    expect(versionLabel({ version: "ff05225-dirty", commit: "ff05225e1b2c3d4e", release: false })).toBe(
      "dev (ff05225)",
    );
  });

  it("says when the commit is not known", () => {
    expect(versionLabel({ version: "dev", commit: "unknown", release: false })).toBe("dev (unknown commit)");
  });
});
