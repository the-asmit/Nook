import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { Meter } from "./Meter";
import { Filter } from "./Tabs";

describe("Meter", () => {
  it("states the usage and turns to a status color near the limit", () => {
    const { container, rerender } = render(<Meter value={3} max={10} label="Apps" />);
    const meter = screen.getByRole("meter", { name: "Apps" });
    expect(meter).toHaveAttribute("aria-valuetext", "3 of 10");
    expect(container.querySelector("rect")).toHaveClass("fill-secondary");
    rerender(<Meter value={9} max={10} label="Apps" />);
    expect(container.querySelector("rect")).toHaveClass("fill-warn");
    rerender(<Meter value={12} max={10} label="Apps" />);
    expect(container.querySelector("rect")).toHaveAttribute("width", "100");
    expect(container.querySelector("rect")).toHaveClass("fill-bad");
  });
});

describe("Filter", () => {
  it("marks the selected option and reports changes", async () => {
    const onChange = vi.fn();
    render(
      <Filter
        label="Show"
        value="a"
        onChange={onChange}
        options={[
          { value: "a", label: "Active", count: 2 },
          { value: "b", label: "Revoked", count: 0 },
        ]}
      />,
    );
    expect(screen.getByRole("button", { name: "Active 2" })).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(screen.getByRole("button", { name: "Revoked 0" }));
    expect(onChange).toHaveBeenCalledWith("b");
  });
});
