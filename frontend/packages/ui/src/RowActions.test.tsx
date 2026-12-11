import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { RowActions } from "./RowActions";

describe("RowActions", () => {
  it("shows up to two actions as buttons, destructive ones in the danger style", async () => {
    const edit = vi.fn();
    render(
      <RowActions
        name="GREETING"
        actions={[
          { label: "Edit", onSelect: edit },
          { label: "Remove", danger: true, onSelect: vi.fn() },
        ]}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Edit GREETING" }));
    expect(edit).toHaveBeenCalledOnce();
    expect(screen.getByRole("button", { name: "Remove GREETING" })).toHaveClass("text-bad");
    expect(screen.getByRole("button", { name: "Edit GREETING" })).not.toHaveClass("text-bad");
    expect(screen.queryByRole("button", { name: "Actions for GREETING" })).toBeNull();
  });

  it("says why an unavailable action is disabled", () => {
    render(
      <RowActions
        name="TOKEN"
        actions={[
          { label: "Edit", disabled: true, disabledReason: "Only admins change secrets", onSelect: vi.fn() },
        ]}
      />,
    );
    const edit = screen.getByRole("button", { name: "Edit TOKEN" });
    expect(edit).toBeDisabled();
    expect(edit).toHaveAttribute("title", "Only admins change secrets");
  });

  it("moves more than two actions into one menu", async () => {
    const remove = vi.fn();
    render(
      <RowActions
        name="node-1"
        actions={[
          { label: "Labels", onSelect: vi.fn() },
          { label: "Drain", onSelect: vi.fn() },
          { label: "Remove", danger: true, onSelect: remove },
        ]}
      />,
    );
    expect(screen.queryByRole("button", { name: "Remove node-1" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Actions for node-1" }));
    const item = screen.getByRole("menuitem", { name: "Remove" });
    expect(item).toHaveClass("text-bad");
    expect(item).not.toHaveClass("text-secondary");
    expect(screen.getByRole("menuitem", { name: "Labels" })).toHaveFocus();
    await userEvent.click(item);
    expect(remove).toHaveBeenCalledOnce();
    expect(screen.getByRole("button", { name: "Actions for node-1" })).toHaveAttribute(
      "aria-expanded",
      "false",
    );
  });
});
