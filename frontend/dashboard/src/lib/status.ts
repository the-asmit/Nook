import type { Schemas } from "../api/client";

import type { Status, Tone } from "@nook/ui";

export type { Status, Tone };

type Health = Schemas["AppHealth"];
type DeploymentStatus = Schemas["DeploymentStatus"];

const health: Record<Health, Status> = {
  running: { label: "Running", tone: "ok" },
  starting: { label: "Starting", tone: "busy" },
  unhealthy: { label: "Unhealthy", tone: "warn", detail: "Failing health checks; restarting." },
  crashed: { label: "Crashed", tone: "bad", detail: "Stopped restarting after repeated crashes." },
  sleeping: {
    label: "Sleeping",
    tone: "sleep",
    detail: "Idle, so it was stopped to free memory; the next visit wakes it.",
  },
  waking: { label: "Waking", tone: "busy" },
  stopped: { label: "Stopped", tone: "off", detail: "Stopped by someone; start it to serve visitors again." },
  not_deployed: { label: "Not deployed", tone: "none" },
  database_unavailable: {
    label: "Database unavailable",
    tone: "bad",
    detail: "The app database server is down.",
  },
};

/** Deployments still on their way to live. */
const inProgress = new Set<DeploymentStatus>(["pending", "uploading", "queued", "building", "deploying"]);

interface AppLike {
  health: Health;
  desired_state?: "running" | "stopped";
  live_deployment: number | null;
}

interface LatestLike {
  number: number;
  status: DeploymentStatus;
}

/**
 * The status shown for an app: "Deploying" while a newer deployment is on
 * its way (a built one counts while the app should run), "Failed" when the
 * newest deployment failed and nothing older is live, otherwise its
 * health. A running app whose newest deployment failed stays "Running":
 * the old version serves, and the deployment column shows the failure.
 */
export function appStatus(app: AppLike, latest: LatestLike | null): Status {
  if (latest && latest.number !== app.live_deployment) {
    const building =
      inProgress.has(latest.status) || (latest.status === "built" && app.desired_state !== "stopped");
    if (building)
      return {
        label: "Deploying",
        tone: "busy",
        detail: `Deployment #${latest.number} is ${latest.status}.`,
      };
    if (latest.status === "failed" && app.live_deployment === null) {
      return { label: "Failed", tone: "fail", detail: `Deployment #${latest.number} failed.` };
    }
  }
  return health[app.health];
}

const deployment: Record<DeploymentStatus, Status> = {
  pending: { label: "Pending", tone: "none" },
  uploading: { label: "Uploading", tone: "busy" },
  queued: { label: "Queued", tone: "busy" },
  building: { label: "Building", tone: "busy" },
  built: { label: "Built", tone: "off", detail: "Built; releases when the app is started." },
  deploying: { label: "Deploying", tone: "busy" },
  live: { label: "Live", tone: "live" },
  failed: { label: "Failed", tone: "fail" },
  superseded: { label: "Superseded", tone: "off" },
  rolled_back: { label: "Rolled back", tone: "off" },
  cancelled: { label: "Canceled", tone: "off" },
};

/** A deployment's status badge. */
export function deploymentStatus(status: DeploymentStatus): Status {
  return deployment[status];
}

/**
 * How a deployment turned out, for the history strip: it went live (even
 * if replaced since), failed, was canceled, is still on its way, or was
 * built and never released.
 */
export function deploymentOutcome(d: Schemas["Deployment"]): Tone {
  if (inProgress.has(d.status)) return "busy";
  if (d.status === "failed") return "fail";
  if (d.status === "cancelled") return "off";
  if (d.live_at) return "ok";
  return "none";
}

/** Whether a deployment may still change (its log and status are live). */
export function deploymentActive(status: DeploymentStatus): boolean {
  return inProgress.has(status);
}

const nodes: Record<Schemas["NodeStatus"], Status> = {
  joining: { label: "Joining", tone: "busy" },
  ready: { label: "Ready", tone: "ok" },
  suspect: { label: "Suspect", tone: "warn", detail: "Missed heartbeats." },
  dead: { label: "Dead", tone: "bad", detail: "No heartbeats; its apps moved elsewhere." },
  draining: { label: "Draining", tone: "warn" },
  removed: { label: "Removed", tone: "off" },
};

/** A node's status badge. */
export function nodeStatus(status: Schemas["NodeStatus"]): Status {
  return nodes[status];
}

const instances: Record<Schemas["Instance"]["state"], Tone> = {
  starting: "busy",
  healthy: "ok",
  unhealthy: "warn",
  stopping: "busy",
  stopped: "off",
  crashed: "bad",
  failed: "fail",
  sleeping: "sleep",
};

/** An instance's state badge. */
export function instanceStatus(state: Schemas["Instance"]["state"]): Status {
  return { label: state.charAt(0).toUpperCase() + state.slice(1), tone: instances[state] };
}
