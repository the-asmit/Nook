import { describe, expect, it } from "vitest";

import { appStatus, deploymentActive, deploymentStatus } from "./status";

const running = { health: "running" as const, desired_state: "running" as const, live_deployment: 3 };

describe("appStatus", () => {
  it("shows the health when the newest deployment is live", () => {
    expect(appStatus(running, { number: 3, status: "live" }).label).toBe("Running");
    expect(appStatus({ ...running, health: "sleeping" }, null).label).toBe("Sleeping");
    expect(appStatus({ ...running, health: "crashed" }, null).tone).toBe("bad");
  });

  it("shows Deploying only while an app's first deployment is on its way", () => {
    const fresh = {
      health: "not_deployed" as const,
      desired_state: "running" as const,
      live_deployment: null,
    };
    for (const status of ["queued", "building", "deploying", "uploading", "pending"] as const) {
      const s = appStatus(fresh, { number: 1, status });
      expect(s.label).toBe("Deploying");
      expect(s.detail).toContain("#1");
    }
    expect(appStatus(fresh, { number: 1, status: "built" }).label).toBe("Deploying");
    // A built deployment waits for a stopped app to be started.
    expect(
      appStatus({ ...fresh, health: "stopped", desired_state: "stopped" }, { number: 1, status: "built" })
        .label,
    ).toBe("Stopped");
  });

  it("keeps the health of a live app while a newer deployment is on its way", () => {
    // The old version keeps serving; only the deployment column changes.
    for (const status of ["queued", "building", "deploying", "uploading", "pending", "built"] as const) {
      expect(appStatus(running, { number: 4, status }).label).toBe("Running");
    }
    expect(appStatus({ ...running, health: "sleeping" }, { number: 4, status: "building" }).label).toBe(
      "Sleeping",
    );
  });

  it("shows Failed only when nothing older serves", () => {
    expect(
      appStatus(
        { ...running, health: "not_deployed", live_deployment: null },
        { number: 1, status: "failed" },
      ).label,
    ).toBe("Failed");
    // The old version keeps serving: the app is still running.
    expect(appStatus(running, { number: 4, status: "failed" }).label).toBe("Running");
  });

  it("covers every health", () => {
    for (const health of [
      "running",
      "starting",
      "unhealthy",
      "crashed",
      "sleeping",
      "waking",
      "stopped",
      "not_deployed",
      "database_unavailable",
    ] as const) {
      expect(appStatus({ ...running, health }, null).label).not.toBe("");
    }
  });
});

describe("deployment statuses", () => {
  it("labels every status and knows which are still changing", () => {
    expect(deploymentStatus("cancelled").label).toBe("Canceled");
    expect(deploymentStatus("live").tone).toBe("live");
    expect(deploymentActive("building")).toBe(true);
    expect(deploymentActive("live")).toBe(false);
    expect(deploymentActive("failed")).toBe(false);
  });
});
