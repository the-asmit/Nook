import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { renderPage } from "../../test/render";
import { percentReserved } from "../admin/Overview";
import { Overview } from "./Overview";

const instance = (state: string) => ({
  id: "i",
  state,
  node: "dev-node",
  address: "127.0.0.1",
  host_port: 41000,
  restart_count: 0,
  started_at: "2026-12-11T07:00:00Z",
  last_healthy_at: "2026-12-11T07:10:00Z",
});

const context = (state: string) => ({
  ws: "acme",
  slug: "web",
  role: "owner" as const,
  workspace: undefined,
  deployments: [],
  app: {
    id: "a",
    slug: "web",
    name: "web",
    port: 8080,
    health_check_path: "/healthz",
    memory_mb: 64,
    cpu_millicores: 250,
    sleep_after: "15m",
    deployments: 1,
    created_at: "2026-11-27T10:00:00Z",
    health: state === "healthy" ? "running" : "sleeping",
    live_deployment: 1,
    instance: instance(state),
  },
});

describe("Overview", () => {
  it("shows a running instance's address and times", () => {
    renderPage(<Overview />, { outlet: context("healthy") });
    expect(screen.getByText("127.0.0.1:41000")).toBeInTheDocument();
    expect(screen.getByText("Last healthy")).toBeInTheDocument();
  });

  it("hides the stopped container's address and times while the app sleeps", () => {
    renderPage(<Overview />, { outlet: context("sleeping") });
    for (const gone of ["Internal address", "Started", "Last healthy", "127.0.0.1:41000"]) {
      expect(screen.queryByText(gone)).toBeNull();
    }
    expect(screen.getByText("dev-node")).toBeInTheDocument();
    expect(screen.getByText(/the next visit starts it again/)).toBeInTheDocument();
  });
});

describe("percentReserved", () => {
  const gib = 1024 ** 3;
  it("never shows a non-zero reservation as 0%", () => {
    expect(percentReserved(0, 8 * gib)).toBe("0%");
    expect(percentReserved(64, 8 * gib)).toBe("<1%");
    expect(percentReserved(2048, 8 * gib)).toBe("25%");
    expect(percentReserved(64, 0)).toBe("0%");
  });
});
