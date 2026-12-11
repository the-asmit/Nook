import type { ReactNode } from "react";

import { absoluteTime, relativeTime } from "./format";

/** A keyboard key, like the K of Ctrl+K. */
export function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="inline-flex h-5 min-w-5 items-center justify-center rounded-sm border border-line-strong bg-surface px-1 font-mono text-xs text-secondary">
      {children}
    </kbd>
  );
}

/** A time shown relative to now, with the exact local time on hover. */
export function RelativeTime({ at, empty = "Never" }: { at: string | null | undefined; empty?: string }) {
  if (!at) return <span className="text-muted">{empty}</span>;
  return (
    <time dateTime={at} title={absoluteTime(at)}>
      {relativeTime(at)}
    </time>
  );
}
