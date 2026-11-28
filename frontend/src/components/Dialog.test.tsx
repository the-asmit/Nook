import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { ApiError } from "../api/client";
import { ConfirmDialog } from "./Dialog";

describe("ConfirmDialog", () => {
  it("starts on Cancel, so Enter does not confirm by accident", () => {
    render(<ConfirmDialog title="Stop web?" confirmLabel="Stop app" onConfirm={vi.fn()} onClose={vi.fn()} />);
    expect(screen.getByRole("dialog", { name: "Stop web?" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cancel" })).toHaveFocus();
  });

  it("needs the name typed exactly before a destructive action", async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn(() => Promise.resolve());
    const onClose = vi.fn();
    render(
      <ConfirmDialog
        title="Delete web?"
        confirmLabel="Delete app"
        confirmText="web"
        onConfirm={onConfirm}
        onClose={onClose}
      />,
    );
    const confirm = screen.getByRole("button", { name: "Delete app" });
    expect(confirm).toBeDisabled();
    const input = screen.getByLabelText(/to confirm/);
    expect(input).toHaveFocus();
    await user.type(input, "we");
    expect(confirm).toBeDisabled();
    await user.type(input, "b");
    expect(confirm).toBeEnabled();
    await user.click(confirm);
    expect(onConfirm).toHaveBeenCalledOnce();
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("keeps a failure in the dialog with its request ID", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(
      <ConfirmDialog
        title="Remove the node?"
        confirmLabel="Remove node"
        onConfirm={() =>
          Promise.reject(new ApiError(409, "conflict", "the node runs the database server", "req-9"))
        }
        onClose={onClose}
      />,
    );
    await user.click(screen.getByRole("button", { name: "Remove node" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "the node runs the database server(request req-9)",
    );
    expect(onClose).not.toHaveBeenCalled();
  });

  it("closes on Cancel and on Escape", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(<ConfirmDialog title="Stop web?" confirmLabel="Stop app" onConfirm={vi.fn()} onClose={onClose} />);
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    screen.getByRole("dialog").dispatchEvent(new Event("cancel", { cancelable: true }));
    expect(onClose).toHaveBeenCalledTimes(2);
  });
});
