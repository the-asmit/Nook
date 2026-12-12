import { describe, expect, it } from "vitest";

import type { Schemas } from "../../api/client";
import { withArticle } from "../workspace/Settings";
import { every } from "./Database";
import { clockTime, historyRows } from "./databaseHistory";
import { tokenState } from "./JoinTokens";
import { clusterHealth } from "./Overview";

const token = (over: Partial<Schemas["JoinToken"]>): Schemas["JoinToken"] => ({
  id: "t",
  prefix: "nook_join_ab",
  max_uses: 2,
  uses: 0,
  created_by: null,
  created_at: "2026-11-01T00:00:00Z",
  expires_at: "2026-11-02T00:00:00Z",
  last_used_at: null,
  revoked_at: null,
  ...over,
});

const overview = (
  nodes: Partial<Schemas["AdminOverview"]["nodes"]>,
  crashed = 0,
): Schemas["AdminOverview"] => ({
  nodes: { total: 2, ready: 2, draining: 0, suspect: 0, dead: 0, joining: 0, ...nodes },
  apps: { total: 3, running: 3, sleeping: 0, crashed, stopped: 0 },
  memory: { total_bytes: 0, reserved_mb: 0, freed_by_sleeping_mb: 0, sleeping_apps: 0 },
  database_server: "",
  events: [],
});

describe("tokenState", () => {
  const now = Date.parse("2026-11-01T12:00:00Z");
  it("orders revoked over used up over expired", () => {
    expect(tokenState(token({}), now)).toBe("active");
    expect(tokenState(token({ uses: 2 }), now)).toBe("used");
    expect(tokenState(token({ expires_at: "2026-11-01T11:00:00Z" }), now)).toBe("expired");
    expect(tokenState(token({ uses: 2, revoked_at: "2026-11-01T10:00:00Z" }), now)).toBe("revoked");
  });
});

describe("clusterHealth", () => {
  it("reports the worst thing that is true", () => {
    expect(clusterHealth(overview({}))).toEqual({ label: "All 2 nodes ready", tone: "ok" });
    expect(clusterHealth(overview({ ready: 1, draining: 1 })).tone).toBe("warn");
    expect(clusterHealth(overview({ ready: 1, suspect: 1 }, 1)).label).toBe("1 app has crashed");
    expect(clusterHealth(overview({ ready: 1, dead: 1 }, 1)).label).toContain("1 of 2 nodes dead");
    expect(clusterHealth(overview({ total: 0, ready: 0 })).tone).toBe("none");
  });
});

describe("wording", () => {
  it("says how often in words", () => {
    expect(every("24h0m0s")).toBe("Every day");
    expect(every("6h0m0s")).toBe("Every 6 hours");
    expect(every("1h30m0s")).toBe("Every 1 hour 30 minutes");
  });
  it("puts the right article before a role", () => {
    expect(withArticle("owner")).toBe("an owner");
    expect(withArticle("admin")).toBe("an admin");
    expect(withArticle("member")).toBe("a member");
  });
});

const server = (id: string, over: Partial<Schemas["DatabaseServer"]>): Schemas["DatabaseServer"] => ({
  id,
  generation: 1,
  state: "fenced",
  node: "n1",
  mode: "restore",
  cause: "retry",
  cause_at: "2026-12-11T13:05:00Z",
  running_at: "2026-12-11T13:06:00Z",
  archived_count: 0,
  archive_failures: 0,
  backup_running: false,
  size_bytes: 0,
  connections: 0,
  container_stopped: true,
  ...over,
});

describe("historyRows", () => {
  it("folds consecutive failed starts into one row and keeps single ones", () => {
    const rows = historyRows([
      server("running", { state: "running" }),
      server("f1", { state: "failed", running_at: null, cause_at: "2026-12-11T13:05:00Z", node: "n2" }),
      server("f2", { state: "removed", running_at: null, node: "n1" }),
      server("f3", { state: "failed", running_at: null, node: "n2" }),
      server("ran", { state: "fenced" }),
      server("f4", { state: "failed", running_at: null }),
    ]);
    expect(rows.map((r) => (r.kind === "failed" ? `${r.count}x ${r.nodes.join("+")}` : r.server.id))).toEqual(
      ["running", "3x n2+n1", "ran", "f4"],
    );
    const group = rows[1];
    expect(group?.kind === "failed" && group.last).toBe("2026-12-11T13:05:00Z");
  });

  it("does not fold a removed server that ran", () => {
    const rows = historyRows([server("a", { state: "removed" }), server("b", { state: "removed" })]);
    expect(rows.every((r) => r.kind === "server")).toBe(true);
  });
});

describe("clockTime", () => {
  it("shows the time today and the date otherwise", () => {
    const now = new Date(2026, 11, 12, 18, 0);
    expect(clockTime(new Date(2026, 11, 12, 13, 5).toISOString(), now)).toBe("13:05");
    expect(clockTime(new Date(2026, 11, 11, 9, 7).toISOString(), now)).toBe("Dec 11, 09:07");
  });
});
