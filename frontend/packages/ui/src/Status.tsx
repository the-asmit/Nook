import { type ReactNode, useState } from "react";

/**
 * What a status means, which decides its lamp color:
 * ok (running, live, ready), busy (starting, waking, deploying),
 * sleep (sleeping), warn (needs attention), bad (crashed, dead),
 * fail (a deployment or start that failed), off (stopped, superseded,
 * canceled) and none (nothing yet: not deployed, pending).
 */
export type Tone = "ok" | "busy" | "sleep" | "warn" | "bad" | "fail" | "off" | "none";

export interface Status {
  label: string;
  tone: Tone;
  /** A sentence explaining the status (tooltip and screen readers). */
  detail?: string;
}

/** The lamp color of each tone, as a background class. */
export const lampColors: Record<Tone, string> = {
  ok: "bg-ok",
  busy: "bg-busy",
  sleep: "bg-sleep",
  warn: "bg-warn",
  bad: "bg-bad",
  fail: "bg-fail",
  off: "bg-off",
  none: "border-[1.5px] border-off",
};

/**
 * Nook's status lamp: a small square like the indicator lamps on a rack.
 * Only statuses use it, and its color is the only status color on screen;
 * the label next to it always says the same thing in words.
 */
export function StatusLamp({ tone, className = "" }: { tone: Tone; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`inline-block size-2.5 shrink-0 rounded-[2px] transition-colors duration-200 ${lampColors[tone]} ${className}`}
    />
  );
}

/** A status: its lamp and its label; the detail is the tooltip. */
export function StatusLabel({ status, className = "" }: { status: Status; className?: string }) {
  // A label that replaced another fades in; the first one does not.
  const [first] = useState(status.label);
  const [changed, setChanged] = useState(false);
  if (!changed && status.label !== first) setChanged(true);
  return (
    <span
      className={`inline-flex items-center gap-2 text-sm whitespace-nowrap text-fg ${className}`}
      title={status.detail}
    >
      <StatusLamp tone={status.tone} />
      <span key={status.label} className={changed ? "animate-fade-in" : undefined}>
        {status.label}
      </span>
      {status.detail ? <span className="sr-only">. {status.detail}</span> : null}
    </span>
  );
}

/** A quiet label, like a role, "secret" or a node label. */
export function Tag({ children, mono = false }: { children: ReactNode; mono?: boolean }) {
  return (
    <span
      className={`inline-flex h-6 items-center rounded-sm border border-line bg-surface px-1.5 text-xs whitespace-nowrap text-secondary ${mono ? "font-mono" : ""}`}
    >
      {children}
    </span>
  );
}
