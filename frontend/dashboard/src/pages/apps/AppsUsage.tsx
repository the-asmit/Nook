import { CountUp, Meter, type Segment, SegmentBar, StatusLamp, type Tone } from "@nook/ui";

import type { Schemas } from "../../api/client";
import { useWorkspaceUsage } from "../../lib/queries";
import { type AppGroup, groupCounts } from "./groups";

/** Megabytes as people read them: "512 MB", "1.5 GB". */
export function memory(mb: number): string {
  if (mb < 1024) return `${mb}\u00a0MB`;
  const gb = mb / 1024;
  return `${Number.isInteger(gb) ? gb : gb.toFixed(1)}\u00a0GB`;
}

/** Apps that hold their memory reservation: an instance is (or is getting) up. */
export const holdsMemory = new Set<Schemas["AppHealth"]>(["running", "starting", "waking", "unhealthy"]);

const stackTones: Segment["tone"][] = ["step-1", "step-2", "step-3"];

/**
 * What the workspace uses against its quota: apps, memory reserved by
 * running instances (each app's share when the list covers all of it), and
 * what its apps are doing now.
 */
export function AppsUsage({
  ws,
  apps,
  complete,
}: {
  ws: string;
  apps: Schemas["AppListItem"][];
  complete: boolean;
}) {
  const usage = useWorkspaceUsage(ws);
  if (!usage.data) return null;
  const { quota, usage: used } = usage.data;
  const holding = apps.filter((a) => holdsMemory.has(a.health)).sort((a, b) => b.memory_mb - a.memory_mb);
  // Each app's share only when the loaded apps account for all of it.
  const perApp = complete && holding.reduce((s, a) => s + a.memory_mb, 0) === used.memory_mb;
  const segments: Segment[] = perApp
    ? holding.map((a, i) => ({
        value: a.memory_mb,
        tone: stackTones[Math.min(i, stackTones.length - 1)] ?? "step-3",
        title: `${a.slug}: ${memory(a.memory_mb)}`,
      }))
    : [{ value: used.memory_mb, tone: "step-1" }];
  const counts = groupCounts(apps);
  const now: { group: AppGroup; label: string; tone: Tone }[] = [
    { group: "running", label: "running", tone: "ok" },
    { group: "sleeping", label: "sleeping", tone: "sleep" },
    { group: "attention", label: "need attention", tone: "bad" },
  ];
  return (
    <section
      aria-label="Workspace usage"
      className="nook-stagger mb-8 grid gap-3 sm:grid-cols-2 xl:grid-cols-[1fr_2fr_1.4fr]"
    >
      <div className="animate-row-in rounded-lg border border-line bg-surface px-5 py-4 shadow-card">
        <p className="text-xs text-muted">Apps</p>
        <p className="mt-1 text-2xl font-semibold tracking-title text-fg">
          <CountUp value={used.apps} />
          <span className="ml-1.5 text-sm font-normal tracking-normal text-muted">of {quota.max_apps}</span>
        </p>
        <Meter value={used.apps} max={quota.max_apps} label="Apps used of the quota" />
      </div>
      <div className="animate-row-in rounded-lg border border-line bg-surface px-5 py-4 shadow-card sm:col-span-2 xl:col-span-1">
        <p className="text-xs text-muted">Memory reserved</p>
        <p className="mt-1 text-2xl font-semibold tracking-title text-fg">
          <CountUp value={used.memory_mb} format={memory} />
          <span className="ml-1.5 text-sm font-normal tracking-normal text-muted">
            of {memory(quota.max_memory_mb)}
          </span>
        </p>
        <SegmentBar
          className="mt-3"
          segments={segments}
          total={Math.max(quota.max_memory_mb, 1)}
          label={`${memory(used.memory_mb)} of ${memory(quota.max_memory_mb)} reserved`}
        />
        {perApp ? (
          <p className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
            {holding.slice(0, 3).map((a, i) => (
              <span key={a.id} className="inline-flex items-center gap-1.5 whitespace-nowrap">
                <span
                  aria-hidden="true"
                  className={`size-2 rounded-sm ${["bg-fg", "bg-secondary", "bg-line-strong"][Math.min(i, 2)]}`}
                />
                {a.slug} {memory(a.memory_mb)}
              </span>
            ))}
          </p>
        ) : null}
        {/* Its own line, so it never wraps in between the legend's entries. */}
        <p className={`${perApp ? "mt-1.5" : "mt-2.5"} text-xs text-muted`}>
          Sleeping and stopped apps reserve none
        </p>
      </div>
      <div className="animate-row-in rounded-lg border border-line bg-surface px-5 py-4 shadow-card">
        <p className="text-xs text-muted">Now</p>
        <ul className="mt-2 flex flex-wrap gap-x-5 gap-y-2 text-sm text-secondary">
          {now.map(({ group, label, tone }) => (
            <li key={group} className="inline-flex items-center gap-2">
              <StatusLamp tone={tone} />
              <span>
                <span className="font-semibold text-fg tabular-nums">{counts[group]}</span> {label}
              </span>
            </li>
          ))}
          {used.builds > 0 ? (
            <li className="inline-flex items-center gap-2">
              <StatusLamp tone="busy" />
              <span>
                <span className="font-semibold text-fg tabular-nums">{used.builds}</span> building
              </span>
            </li>
          ) : null}
        </ul>
      </div>
    </section>
  );
}
