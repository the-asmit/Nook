import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Search } from "@nook/ui";
import { afterEach, describe, expect, it, vi } from "vitest";

import { json, renderPage, stubFetch } from "../../test/render";
import { CommandPalette } from "./CommandPalette";
import { appActions, type Command, filterCommands } from "./commands";

afterEach(() => {
  vi.restoreAllMocks();
});

const page = (id: string, label: string, keywords?: string): Command => ({
  id,
  group: "Pages",
  label,
  keywords,
  icon: Search,
  run: () => undefined,
});

describe("filterCommands", () => {
  const commands = [page("a", "Join tokens", "admin add node"), page("b", "Members", "invite people")];
  it("matches every word against labels and keywords", () => {
    expect(filterCommands(commands, "").map((c) => c.id)).toEqual(["a", "b"]);
    expect(filterCommands(commands, "add node").map((c) => c.id)).toEqual(["a"]);
    expect(filterCommands(commands, "INVITE").map((c) => c.id)).toEqual(["b"]);
    expect(filterCommands(commands, "invite node")).toEqual([]);
  });
});

describe("appActions", () => {
  const app = (over: object) =>
    ({
      slug: "web",
      name: "web",
      url: "http://web",
      desired_state: "running",
      health: "running",
      ...over,
    }) as never;
  const act = { start: vi.fn(), wake: vi.fn(), stop: vi.fn(), open: vi.fn() };
  const labels = (over: object) => appActions(app(over), act).map((c) => c.label);
  it("offers what the app's state allows", () => {
    expect(labels({})).toEqual(["Open web", "Stop web"]);
    expect(labels({ health: "sleeping" })).toEqual(["Open web", "Wake web", "Stop web"]);
    expect(labels({ desired_state: "stopped", health: "stopped" })).toEqual(["Open web", "Start web"]);
    expect(labels({ health: "not_deployed", url: undefined })).toEqual([]);
  });
});

describe("CommandPalette", () => {
  it("has no theme or sign-out commands: those live in the account menu", async () => {
    stubFetch({
      "GET /api/v1/workspaces/alice/apps": () => json({ items: [], next_cursor: null }),
      "GET /api/v1/workspaces": () => json({ items: [], next_cursor: null }),
    });
    renderPage(
      <CommandPalette ws="alice" onClose={vi.fn()} onCreateWorkspace={vi.fn()} onStopApp={vi.fn()} />,
    );
    expect(await screen.findByRole("option", { name: "Create a workspace" })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: /theme|sign out/i })).toBeNull();
  });

  it("finds an app by typing and opens it with Enter", async () => {
    stubFetch({
      "GET /api/v1/workspaces/alice/apps": () =>
        json({ items: [{ slug: "hello-go", name: "hello-go" }], next_cursor: null }),
      "GET /api/v1/workspaces": () =>
        json({ items: [{ slug: "alice", name: "Alice", personal: true, role: "owner" }], next_cursor: null }),
    });
    const onClose = vi.fn();
    renderPage(
      <CommandPalette ws="alice" onClose={onClose} onCreateWorkspace={vi.fn()} onStopApp={vi.fn()} />,
    );
    const input = screen.getByRole("combobox", { name: "Search apps, pages and actions" });
    expect(input).toHaveFocus();
    await screen.findByRole("option", { name: /hello-go/ });
    await userEvent.type(input, "hello");
    expect(screen.getAllByRole("option")).toHaveLength(1);
    expect(screen.getByRole("option", { name: /hello-go/ })).toHaveAttribute("aria-selected", "true");
    await userEvent.keyboard("{Enter}");
    expect(onClose).toHaveBeenCalled();
  });

  it("moves the selection with the arrow keys and says when nothing matches", async () => {
    stubFetch({
      "GET /api/v1/workspaces/alice/apps": () => json({ items: [], next_cursor: null }),
      "GET /api/v1/workspaces": () => json({ items: [], next_cursor: null }),
    });
    renderPage(
      <CommandPalette ws="alice" onClose={vi.fn()} onCreateWorkspace={vi.fn()} onStopApp={vi.fn()} />,
    );
    const input = screen.getByRole("combobox");
    await userEvent.type(input, "admin");
    const options = screen.getAllByRole("option");
    expect(options[0]).toHaveAttribute("aria-selected", "true");
    await userEvent.keyboard("{ArrowDown}");
    expect(options[1]).toHaveAttribute("aria-selected", "true");
    expect(input).toHaveAttribute("aria-activedescendant", options[1]?.id);
    await userEvent.keyboard("{ArrowUp}{ArrowUp}");
    expect(options.at(-1)).toHaveAttribute("aria-selected", "true");
    await userEvent.clear(input);
    await userEvent.type(input, "zzz");
    expect(screen.getByText('Nothing matches "zzz"')).toBeInTheDocument();
  });
});
