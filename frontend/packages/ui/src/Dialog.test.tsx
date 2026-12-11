import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { ConfirmDialog, Dialog } from "./Dialog";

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
          Promise.reject(
            Object.assign(new Error("the node runs the database server"), { requestId: "req-9" }),
          )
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

describe("Dialog", () => {
  it("starts on its first field, not on the close button", () => {
    render(
      <Dialog title="Labels of node-1" onClose={vi.fn()} footer={<button type="button">Save</button>}>
        <label>
          Key <input />
        </label>
        <label>
          Value <input />
        </label>
      </Dialog>,
    );
    expect(screen.getByLabelText("Key")).toHaveFocus();
  });

  it("starts on its first action when it has no fields", () => {
    render(
      <Dialog title="Join command" onClose={vi.fn()} footer={<button type="button">Done</button>}>
        <p>Run this on the machine.</p>
      </Dialog>,
    );
    expect(screen.getByRole("button", { name: "Done" })).toHaveFocus();
  });

  it("starts on the dialog itself when there is nothing else", () => {
    render(<Dialog title="About" onClose={vi.fn()} />);
    expect(screen.getByRole("dialog", { name: "About" })).toHaveFocus();
  });
});
