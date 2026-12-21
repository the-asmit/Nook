// @vitest-environment node
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { releasesRepository, siteURL } from "../../site.config.mjs";
import { fillScript } from "./install-script";

const script = readFileSync(
  fileURLToPath(new URL("../../../../deploy/install/install.sh", import.meta.url)),
  "utf8",
);

describe("fillScript", () => {
  it("fills every placeholder of the installer from site.config.mjs", () => {
    const out = fillScript(script);
    expect(out).toContain(`SITE_URL='${siteURL}'`);
    expect(out).toContain(`REPOSITORY='${releasesRepository}'`);
    expect(out).toContain(`curl -fsSL ${siteURL}/install.sh | sh`);
    expect(out).not.toMatch(/@[A-Z_]+@/);
  });

  it("fails on a placeholder it does not know", () => {
    expect(() => fillScript("X='@OTHER@'")).toThrow("@OTHER@");
  });
});
