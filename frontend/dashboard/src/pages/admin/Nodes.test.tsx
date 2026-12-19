import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { json, renderPage, stubFetch } from "../../test/render";
import { Nodes } from "./Nodes";

const node = (name: string, expired: boolean) => ({
  id: name,
  name,
  status: expired ? "dead" : "ready",
  draining: false,
  labels: {},
  hostname: `${name}.internal`,
  addresses: ["10.0.0.5"],
  cpu_count: 4,
  memory_total_bytes: 8 << 30,
  disk_total_bytes: 100 << 30,
  docker_version: "29.1.3",
  agent_version: "v1.0.0",
  os: "linux",
  arch: "amd64",
  joined_at: "2026-12-01T10:00:00Z",
  last_heartbeat_at: "2026-12-17T09:43:00Z",
  heartbeat: null,
  certificate_expires_at: expired ? "2026-12-18T07:38:43Z" : "2027-01-18T07:38:43Z",
  certificate_expired: expired,
});

describe("nodes", () => {
  it("marks a node whose certificate expired and shows how to join it again", async () => {
    stubFetch({
      "GET /api/v1/nodes": () =>
        json({ items: [node("worker-1", true), node("worker-2", false)], next_cursor: null }),
    });
    renderPage(<Nodes />);
    const expiredRow = (await screen.findByText("worker-1")).closest("tr");
    const healthyRow = screen.getByText("worker-2").closest("tr");
    if (!expiredRow || !healthyRow) throw new Error("node rows missing");
    expect(within(expiredRow).getByText("Certificate expired")).toBeInTheDocument();
    expect(within(healthyRow).queryByText("Certificate expired")).not.toBeInTheDocument();
    expect(within(healthyRow).queryByRole("button", { name: /join .* again/i })).not.toBeInTheDocument();

    await userEvent.click(within(expiredRow).getByRole("button", { name: "How to join worker-1 again" }));
    const dialog = await screen.findByRole("dialog", { name: "Join worker-1 again" });
    expect(within(dialog).getByRole("link", { name: "Create a join token" })).toHaveAttribute(
      "href",
      "/admin/join-tokens",
    );
    expect(within(dialog).getByText(/On worker-1\.internal, run that command/)).toBeInTheDocument();
    expect(within(dialog).getByText("nook-agent run")).toBeInTheDocument();
  });
});
