import { type ReactNode, useState } from "react";

/**
 * What a status means, which decides its dot color:
 * ok (running, ready), live (the deployment that serves: the accent),
 * busy (starting, waking, deploying: the accent, breathing),
 * sleep (sleeping), warn (needs attention), bad (crashed, dead),
 * fail (a deployment or start that failed), off (stopped, superseded,
 * canceled) and none (nothing yet: not deployed, pending).
 */
export type Tone = "ok" | "live" | "busy" | "sleep" | "warn" | "bad" | "fail" | "off" | "none";

export interface Status {
  label: string;
  tone: Tone;
  /** A sentence explaining the status (tooltip and screen readers). */
  detail?: string;
}

/** The dot color of each tone, as a background class. */
export const lampColors: Record<Tone, string> = {
  ok: "bg-ok",
  live: "bg-accent",
  busy: "bg-busy nook-dot-busy",
  sleep: "bg-sleep nook-dot-rest",
  warn: "bg-warn",
  bad: "bg-bad",
  fail: "bg-fail",
  off: "bg-off",
  none: "border-[1.5px] border-off",
};

/**
 * Nook's status dot: one small round shape for every status. Only
 * statuses use it, and its color is the only status color on screen; the
 * label next to it always says the same thing in words. In-progress
 * statuses breathe a soft halo.
 */
export function StatusLamp({ tone, className = "" }: { tone: Tone; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`relative inline-block size-2 shrink-0 rounded-full transition-colors duration-200 ${lampColors[tone]} ${className}`}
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
      className={`inline-flex h-6 items-center rounded-sm border border-line bg-raised/60 px-1.5 text-xs whitespace-nowrap text-secondary ${mono ? "font-mono" : ""}`}
    >
      {children}
    </span>
  );
}
