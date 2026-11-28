import type { Schemas } from "../api/client";

/** The color family of a badge. */
export type Tone = "success" | "warning" | "danger" | "info" | "neutral";

export interface Status {
  label: string;
  tone: Tone;
  /** Shown as the badge's description (also read by screen readers). */
  detail?: string;
}

type Health = Schemas["AppHealth"];
type DeploymentStatus = Schemas["DeploymentStatus"];

const health: Record<Health, Status> = {
  running: { label: "Running", tone: "success" },
  starting: { label: "Starting", tone: "info" },
  unhealthy: { label: "Unhealthy", tone: "warning", detail: "Failing health checks; restarting." },
  crashed: { label: "Crashed", tone: "danger", detail: "Stopped restarting after repeated crashes." },
  sleeping: { label: "Sleeping", tone: "neutral", detail: "Wakes on the next request." },
  waking: { label: "Waking", tone: "info" },
  stopped: { label: "Stopped", tone: "neutral" },
  not_deployed: { label: "Not deployed", tone: "neutral" },
  database_unavailable: {
    label: "Database unavailable",
    tone: "danger",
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
        tone: "info",
        detail: `Deployment #${latest.number} is ${latest.status}.`,
      };
    if (latest.status === "failed" && app.live_deployment === null) {
      return { label: "Failed", tone: "danger", detail: `Deployment #${latest.number} failed.` };
    }
  }
  return health[app.health];
}

const deployment: Record<DeploymentStatus, Status> = {
  pending: { label: "Pending", tone: "neutral" },
  uploading: { label: "Uploading", tone: "info" },
  queued: { label: "Queued", tone: "info" },
  building: { label: "Building", tone: "info" },
  built: { label: "Built", tone: "neutral", detail: "Built; releases when the app is started." },
  deploying: { label: "Deploying", tone: "info" },
  live: { label: "Live", tone: "success" },
  failed: { label: "Failed", tone: "danger" },
  superseded: { label: "Superseded", tone: "neutral" },
  rolled_back: { label: "Rolled back", tone: "neutral" },
  cancelled: { label: "Canceled", tone: "neutral" },
};

/** A deployment's status badge. */
export function deploymentStatus(status: DeploymentStatus): Status {
  return deployment[status];
}

/** Whether a deployment may still change (its log and status are live). */
export function deploymentActive(status: DeploymentStatus): boolean {
  return inProgress.has(status);
}

const nodes: Record<Schemas["NodeStatus"], Status> = {
  joining: { label: "Joining", tone: "info" },
  ready: { label: "Ready", tone: "success" },
  suspect: { label: "Suspect", tone: "warning", detail: "Missed heartbeats." },
  dead: { label: "Dead", tone: "danger", detail: "No heartbeats; its apps moved elsewhere." },
  draining: { label: "Draining", tone: "warning" },
  removed: { label: "Removed", tone: "neutral" },
};

/** A node's status badge. */
export function nodeStatus(status: Schemas["NodeStatus"]): Status {
  return nodes[status];
}

const instances: Record<Schemas["Instance"]["state"], Tone> = {
  starting: "info",
  healthy: "success",
  unhealthy: "warning",
  stopping: "neutral",
  stopped: "neutral",
  crashed: "danger",
  failed: "danger",
  sleeping: "neutral",
};

/** An instance's state badge. */
export function instanceStatus(state: Schemas["Instance"]["state"]): Status {
  return { label: state.charAt(0).toUpperCase() + state.slice(1), tone: instances[state] };
}
