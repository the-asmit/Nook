import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { StatusLabel, Tag } from "./Status";

describe("StatusLabel", () => {
  it("shows the label, with the detail as tooltip and for screen readers", () => {
    render(
      <StatusLabel status={{ label: "Sleeping", tone: "sleep", detail: "Wakes on the next request." }} />,
    );
    const label = screen.getByText("Sleeping").parentElement;
    expect(label).toHaveAttribute("title", "Wakes on the next request.");
    expect(label).toHaveTextContent("Sleeping. Wakes on the next request.");
  });

  it("colors only the lamp, never the text", () => {
    const { container } = render(<StatusLabel status={{ label: "Crashed", tone: "bad" }} />);
    expect(screen.getByText("Crashed").parentElement).toHaveClass("text-fg");
    expect(container.querySelector('[aria-hidden="true"]')).toHaveClass("bg-bad");
  });

  it("gives each state its own lamp color", () => {
    const tones = ["ok", "busy", "sleep", "bad", "fail", "off"] as const;
    const classes = tones.map((tone) => {
      const { container } = render(<StatusLabel status={{ label: tone, tone }} />);
      return container.querySelector('[aria-hidden="true"]')?.className ?? "";
    });
    expect(new Set(classes).size).toBe(tones.length);
  });

  it("draws not-yet statuses as hollow lamps", () => {
    const { container } = render(<StatusLabel status={{ label: "Not deployed", tone: "none" }} />);
    expect(container.querySelector('[aria-hidden="true"]')).toHaveClass("border-off");
  });
});

describe("Tag", () => {
  it("renders quiet text", () => {
    render(<Tag>secret</Tag>);
    expect(screen.getByText("secret")).toHaveClass("text-secondary");
  });
});
