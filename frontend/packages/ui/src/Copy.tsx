import { useEffect, useState } from "react";

import { Check, Copy, Icon } from "./Icon";

/** Copies value to the clipboard and confirms it for a moment. */
export function CopyButton({ value, label = "Copy" }: { value: string; label?: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  useEffect(() => {
    if (state === "idle") return;
    const t = setTimeout(() => {
      setState("idle");
    }, 1500);
    return () => {
      clearTimeout(t);
    };
  }, [state]);
  return (
    <button
      type="button"
      onClick={() => {
        navigator.clipboard.writeText(value).then(
          () => {
            setState("copied");
          },
          () => {
            setState("failed");
          },
        );
      }}
      className="inline-flex size-7 shrink-0 items-center justify-center rounded-md text-muted transition-colors duration-150 hover:bg-hover hover:text-fg"
      aria-label={label}
      title={label}
    >
      <Icon icon={state === "copied" ? Check : Copy} className={state === "copied" ? "text-ok" : ""} />
      <span role="status" className="sr-only">
        {state === "copied" ? "Copied" : state === "failed" ? "Copying failed" : ""}
      </span>
    </button>
  );
}

/** A shell command in monospace with a copy button. */
export function CommandBlock({ command, label = "Copy command" }: { command: string; label?: string }) {
  return (
    <div className="flex items-start gap-2 rounded-md border border-line bg-log-bg py-1.5 pr-1.5 pl-3 text-log-fg">
      <code className="min-w-0 flex-1 overflow-x-auto overflow-y-hidden py-1 text-xs leading-5 whitespace-pre">
        {command}
      </code>
      <span className="text-log-muted [&_button:hover]:bg-white/10 [&_button:hover]:text-log-fg [&_button]:text-log-muted">
        <CopyButton value={command} label={label} />
      </span>
    </div>
  );
}

/** A monospace value (ID, URL, digest) with a copy button. */
export function CopyValue({ value, display, label }: { value: string; display?: string; label?: string }) {
  return (
    <span className="inline-flex max-w-full items-center gap-1">
      <code className="truncate font-mono text-xs text-fg" title={value}>
        {display ?? value}
      </code>
      <CopyButton value={value} label={label ?? `Copy ${value}`} />
    </span>
  );
}
