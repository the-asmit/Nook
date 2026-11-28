import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { appStatus } from "../lib/status";
import { StatusBadge } from "./Badge";

describe("StatusBadge", () => {
  it("shows the label, with the detail as tooltip and for screen readers", () => {
    render(<StatusBadge status={appStatus({ health: "crashed", live_deployment: 2 }, null)} />);
    const badge = screen.getByText("Crashed");
    expect(badge).toHaveAttribute("title", "Stopped restarting after repeated crashes.");
    expect(badge).toHaveTextContent("Crashed: Stopped restarting after repeated crashes.");
  });

  it("colors by tone", () => {
    render(<StatusBadge status={{ label: "Running", tone: "success" }} />);
    expect(screen.getByText("Running")).toHaveClass("text-success");
  });
});
