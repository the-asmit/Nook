import type { Schemas } from "../../api/client";

type Server = Schemas["DatabaseServer"];

/** One row of the server history: a server, or a run of failed starts. */
export type HistoryRow =
  | { kind: "server"; server: Server }
  | { kind: "failed"; key: string; count: number; last: string; nodes: string[] };

/** A start that never got the server running (failed, or since removed). */
function failedStart(g: Server): boolean {
  return g.running_at === null && (g.state === "failed" || g.state === "removed");
}

/**
 * Folds consecutive failed starts (servers come newest first) into one row,
 * so a server that kept failing to start reads as one event, not a page of
 * identical rows. A single failed start stays a row of its own.
 */
export function historyRows(servers: Server[]): HistoryRow[] {
  const rows: HistoryRow[] = [];
  let run: Server[] = [];
  const flush = () => {
    if (run.length === 1 && run[0]) {
      rows.push({ kind: "server", server: run[0] });
    } else if (run.length > 1 && run[0]) {
      rows.push({
        kind: "failed",
        key: run[0].id,
        count: run.length,
        last: run[0].cause_at,
        nodes: [...new Set(run.map((g) => g.node))],
      });
    }
    run = [];
  };
  for (const g of servers) {
    if (failedStart(g)) {
      run.push(g);
      continue;
    }
    flush();
    rows.push({ kind: "server", server: g });
  }
  flush();
  return rows;
}

/** "13:05" today, "Dec 11, 13:05" on another day. */
export function clockTime(iso: string, now = new Date()): string {
  const at = new Date(iso);
  const time = at.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  if (at.toDateString() === now.toDateString()) return time;
  return `${at.toLocaleDateString("en-US", { month: "short", day: "numeric" })}, ${time}`;
}
