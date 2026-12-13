import type { Schemas } from "../../api/client";
import { appStatus } from "../../lib/status";

/** The filters of the apps list. */
export type AppGroup = "running" | "sleeping" | "attention" | "stopped";

/**
 * Which filter an app falls under, by the status the list shows for it:
 * running (or getting there), sleeping, needing attention (crashed,
 * failing health checks, a failed first deployment, no database) or
 * stopped (including never deployed).
 */
export function appGroup(app: Schemas["AppListItem"]): AppGroup {
  const tone = appStatus(app, app.latest_deployment).tone;
  if (tone === "sleep") return "sleeping";
  if (tone === "bad" || tone === "fail" || tone === "warn") return "attention";
  if (tone === "off" || tone === "none") return "stopped";
  return "running";
}

/** How many apps fall under each filter. */
export function groupCounts(apps: Schemas["AppListItem"][]): Record<AppGroup, number> {
  const counts: Record<AppGroup, number> = { running: 0, sleeping: 0, attention: 0, stopped: 0 };
  for (const a of apps) counts[appGroup(a)] += 1;
  return counts;
}
