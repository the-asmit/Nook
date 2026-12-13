import { Icon, Modal, Search } from "@nook/ui";
import { type KeyboardEvent, useEffect, useId, useRef, useState } from "react";

import { type Command, filterCommands, useCommands } from "./commands";

const groups: Command["group"][] = ["Actions", "Apps", "Pages", "Workspaces"];

/**
 * Ctrl/Cmd+K: jump to an app, page or workspace, or run an action, by
 * typing. A combobox over a listbox; arrows move, Enter runs, Escape closes.
 */
export function CommandPalette({
  ws,
  onClose,
  onCreateWorkspace,
  onStopApp,
}: {
  ws: string;
  onClose: () => void;
  onCreateWorkspace: () => void;
  onStopApp: (slug: string) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const listId = useId();
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const commands = useCommands(ws, { createWorkspace: onCreateWorkspace, stopApp: onStopApp });
  const matches = filterCommands(commands, query);
  // Arrow keys follow the order on screen, which is by group.
  const shown = groups.flatMap((g) => matches.filter((c) => c.group === g)).slice(0, 50);
  const current = shown[Math.min(active, shown.length - 1)];
  // Where each option is in the list, for the mouse (no search per move).
  const position = new Map(shown.map((c, i) => [c.id, i]));

  useEffect(() => {
    document.getElementById(`${listId}-${current?.id ?? ""}`)?.scrollIntoView({ block: "nearest" });
  }, [current, listId]);

  const run = (c: Command | undefined) => {
    if (!c) return;
    onClose();
    c.run();
  };
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const step = e.key === "ArrowDown" ? 1 : -1;
      setActive((a) => (Math.min(a, shown.length - 1) + step + shown.length) % Math.max(shown.length, 1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      run(current);
    }
  };

  return (
    <Modal
      label="Command palette"
      onClose={onClose}
      initialFocus={input}
      dismissOnBackdrop
      className="nook-layer-palette nook-gloss nook-gloss-glow mx-auto mt-[12vh] w-[min(36rem,calc(100vw-2rem))] overflow-hidden overscroll-contain rounded-xl p-0 text-fg"
    >
      <div className="flex items-center gap-3 border-b border-line px-4">
        <Icon icon={Search} className="text-muted" />
        <input
          ref={input}
          role="combobox"
          aria-expanded="true"
          aria-controls={listId}
          aria-activedescendant={current ? `${listId}-${current.id}` : undefined}
          aria-autocomplete="list"
          aria-label="Search apps, pages and actions"
          placeholder="Search apps, pages and actions"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(0);
          }}
          onKeyDown={onKeyDown}
          maxLength={100}
          className="h-12 min-w-0 flex-1 bg-transparent text-base text-fg outline-none placeholder:text-muted"
        />
      </div>
      <div
        id={listId}
        role="listbox"
        aria-label="Results"
        className="max-h-[min(24rem,60vh)] overflow-y-auto p-2"
      >
        {shown.length === 0 ? (
          <p className="px-3 py-6 text-center text-base text-secondary">Nothing matches {`"${query}"`}</p>
        ) : (
          groups.map((g) => {
            const items = shown.filter((c) => c.group === g);
            if (items.length === 0) return null;
            return (
              <div key={g} role="group" aria-labelledby={`${listId}-g-${g}`} className="py-1">
                <div
                  id={`${listId}-g-${g}`}
                  role="presentation"
                  className="px-3 pt-2 pb-1 text-xs text-muted"
                >
                  {g}
                </div>
                {items.map((c) => {
                  const selected = c.id === current?.id;
                  return (
                    <div
                      key={c.id}
                      id={`${listId}-${c.id}`}
                      role="option"
                      aria-selected={selected}
                      onMouseMove={() => {
                        setActive(position.get(c.id) ?? 0);
                      }}
                      onClick={() => {
                        run(c);
                      }}
                      className={`flex h-9 cursor-pointer items-center gap-3 rounded-md px-3 text-sm ${
                        selected ? "bg-raised text-fg" : "text-secondary"
                      }`}
                    >
                      <Icon icon={c.icon} className={selected ? "text-accent" : "text-muted"} />
                      <span className="min-w-0 flex-1 truncate">{c.label}</span>
                      {c.hint ? <span className="font-mono text-xs text-muted">{c.hint}</span> : null}
                    </div>
                  );
                })}
              </div>
            );
          })
        )}
      </div>
    </Modal>
  );
}
