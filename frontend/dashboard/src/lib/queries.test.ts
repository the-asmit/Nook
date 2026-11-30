import { describe, expect, it } from "vitest";

import { deploymentChanging } from "./queries";

describe("deploymentChanging", () => {
  const running = { desired_state: "running", live_deployment: 4 } as const;
  it("keeps following a built deployment until it is released", () => {
    expect(deploymentChanging({ number: 5, status: "built" }, running)).toBe(true);
    expect(deploymentChanging({ number: 1, status: "built" }, { ...running, live_deployment: null })).toBe(
      true,
    );
  });
  it("treats built as final for stopped apps and overtaken deployments", () => {
    expect(deploymentChanging({ number: 5, status: "built" }, { ...running, desired_state: "stopped" })).toBe(
      false,
    );
    expect(deploymentChanging({ number: 3, status: "built" }, running)).toBe(false);
  });
  it("knows the other states", () => {
    expect(deploymentChanging({ number: 5, status: "deploying" }, running)).toBe(true);
    expect(deploymentChanging({ number: 4, status: "live" }, running)).toBe(false);
  });
});
