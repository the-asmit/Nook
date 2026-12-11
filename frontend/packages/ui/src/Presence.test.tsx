import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";

import { Menu } from "./Menu";
import { exitMs } from "./motion";
import { Presence, useLeaving } from "./Presence";

function Content({ text }: { text: string }) {
  return <p>{`${text} ${useLeaving() ? "leaving" : "here"}`}</p>;
}

afterEach(() => {
  vi.useRealTimers();
});

describe("Presence", () => {
  it("keeps content for its exit, then removes it", () => {
    vi.useFakeTimers();
    const { rerender } = render(<Presence>{<Content text="a" />}</Presence>);
    expect(screen.getByText("a here")).toBeInTheDocument();
    rerender(<Presence>{null}</Presence>);
    expect(screen.getByText("a leaving")).toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(exitMs);
    });
    expect(screen.queryByText(/^a/)).toBeNull();
  });

  it("shows new content at once when reopened during the exit", () => {
    vi.useFakeTimers();
    const { rerender } = render(<Presence>{<Content text="a" />}</Presence>);
    rerender(<Presence>{null}</Presence>);
    rerender(<Presence>{<Content text="b" />}</Presence>);
    act(() => {
      vi.advanceTimersByTime(exitMs * 2);
    });
    expect(screen.getByText("b here")).toBeInTheDocument();
  });
});

describe("a segmented menu item", () => {
  it("reports the choice and keeps the menu open", async () => {
    const onChange = vi.fn();
    render(
      <MemoryRouter>
        <Menu
          label="Account"
          button="alice"
          items={[
            {
              kind: "segmented",
              label: "Theme",
              value: "system",
              onChange,
              options: [
                { value: "system", label: "System" },
                { value: "dark", label: "Dark" },
              ],
            },
          ]}
        />
      </MemoryRouter>,
    );
    await userEvent.click(screen.getByRole("button", { name: /Account/ }));
    expect(screen.getByRole("menuitemradio", { name: "System" })).toHaveAttribute("aria-checked", "true");
    await userEvent.keyboard("{ArrowRight}");
    expect(screen.getByRole("menuitemradio", { name: "Dark" })).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    expect(onChange).toHaveBeenCalledWith("dark");
    expect(screen.getByRole("menu", { name: "Account" })).toBeInTheDocument();
  });
});
