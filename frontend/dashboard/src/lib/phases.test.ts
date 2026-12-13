import { describe, expect, it } from "vitest";

import type { Schemas } from "../api/client";
import { deploymentPhases } from "./phases";

const base: Schemas["Deployment"] = {
  number: 7,
  status: "live",
  kind: "build",
  source_size: 1,
  source_sha256: "",
  image_digest: null,
  image: null,
  failure_reason: "",
  cancel_requested: false,
  created_at: "2026-12-13T10:00:00Z",
  queued_at: "2026-12-13T10:00:00Z",
  building_at: "2026-12-13T10:00:03Z",
  built_at: "2026-12-13T10:00:44Z",
  deploying_at: "2026-12-13T10:00:44Z",
  live_at: "2026-12-13T10:00:51Z",
} as Schemas["Deployment"];

describe("deployment phases", () => {
  it("measures each finished phase of a build", () => {
    expect(deploymentPhases(base)).toEqual([
      { label: "Queued", seconds: 3, state: "done" },
      { label: "Building", seconds: 41, state: "done" },
      { label: "Deploying", seconds: 7, state: "done" },
    ]);
  });

  it("marks the current phase active and the rest waiting", () => {
    const d = { ...base, status: "building" as const, built_at: null, deploying_at: null, live_at: null };
    expect(deploymentPhases(d, Date.parse("2026-12-13T10:00:13Z"))).toEqual([
      { label: "Queued", seconds: 3, state: "done" },
      { label: "Building", seconds: 10, state: "active" },
      { label: "Deploying", seconds: null, state: "waiting" },
    ]);
  });

  it("shows where a failed build stopped", () => {
    const d = {
      ...base,
      status: "failed" as const,
      built_at: null,
      deploying_at: null,
      live_at: null,
      failed_at: "2026-12-13T10:00:17Z",
    };
    expect(deploymentPhases(d).map((p) => [p.state, p.seconds])).toEqual([
      ["done", 3],
      ["failed", 14],
      ["waiting", null],
    ]);
  });

  it("has only the release for an environment change", () => {
    const d = { ...base, kind: "config" as const, queued_at: null, building_at: null, built_at: null };
    expect(deploymentPhases(d)).toEqual([{ label: "Deploying", seconds: 7, state: "done" }]);
  });
});
