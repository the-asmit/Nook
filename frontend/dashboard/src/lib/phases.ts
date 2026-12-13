import type { Phase } from "@nook/ui";

import type { Schemas } from "../api/client";

type Deployment = Schemas["Deployment"];

interface Step {
  label: string;
  /** The status while the deployment is in this phase. */
  status: Schemas["DeploymentStatus"];
  start: (d: Deployment) => string | null | undefined;
  end: (d: Deployment) => string | null | undefined;
}

const queued: Step = {
  label: "Queued",
  status: "queued",
  start: (d) => d.queued_at,
  end: (d) => d.building_at,
};
const building: Step = {
  label: "Building",
  status: "building",
  start: (d) => d.building_at,
  end: (d) => d.built_at,
};
const deploying: Step = {
  label: "Deploying",
  status: "deploying",
  start: (d) => d.deploying_at,
  end: (d) => d.live_at,
};

const seconds = (from: string, to: string | number) =>
  Math.max(0, ((typeof to === "number" ? to : Date.parse(to)) - Date.parse(from)) / 1000);

/**
 * A deployment's way to live as timeline phases: queued, building and
 * deploying for a build; only deploying for an environment change or a
 * rollback (it reuses an image). Each phase is done (with how long it
 * took), active (how long so far), failed (where it stopped) or waiting.
 */
export function deploymentPhases(d: Deployment, now: number = Date.now()): Phase[] {
  const steps = d.kind === "build" ? [queued, building, deploying] : [deploying];
  const stopped = d.status === "failed" || d.status === "cancelled";
  return steps.map((s): Phase => {
    const start = s.start(d);
    const end = s.end(d);
    if (start && end) return { label: s.label, seconds: seconds(start, end), state: "done" };
    if (!start) return { label: s.label, seconds: null, state: "waiting" };
    if (stopped) {
      const at = d.failed_at ?? d.canceled_at;
      return { label: s.label, seconds: at ? seconds(start, at) : null, state: "failed" };
    }
    if (d.status === s.status) return { label: s.label, seconds: seconds(start, now), state: "active" };
    // Started, not finished, and no longer current (built, waiting to release).
    return { label: s.label, seconds: null, state: "done" };
  });
}
