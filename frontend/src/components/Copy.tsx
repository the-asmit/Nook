import { useEffect, useState } from "react";

import { Check, Copy } from "./Icons";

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
      className="inline-flex shrink-0 items-center gap-1 rounded p-1 text-muted hover:bg-subtle hover:text-fg"
      aria-label={label}
      title={label}
    >
      {state === "copied" ? <Check className="text-success" /> : <Copy />}
      <span role="status" className="sr-only">
        {state === "copied" ? "Copied" : state === "failed" ? "Copying failed" : ""}
      </span>
    </button>
  );
}

/** A shell command in monospace with a copy button. */
export function CommandBlock({ command, label = "Copy command" }: { command: string; label?: string }) {
  return (
    <div className="flex items-start gap-2 rounded-md bg-code-bg px-3 py-2 text-code-fg">
      <code className="min-w-0 flex-1 overflow-x-auto py-0.5 text-xs leading-5 whitespace-pre">
        {command}
      </code>
      <CopyButton value={command} label={label} />
    </div>
  );
}

/** A monospace value (ID, URL, digest) with a copy button. */
export function CopyValue({ value, display, label }: { value: string; display?: string; label?: string }) {
  return (
    <span className="inline-flex max-w-full items-center gap-1">
      <code className="truncate text-xs">{display ?? value}</code>
      <CopyButton value={value} label={label ?? `Copy ${value}`} />
    </span>
  );
}
