import { type ReactNode, useState } from "react";

import { lampClass, type Tone } from "./tones";

export { lampClass, lampColors, type Tone } from "./tones";

export interface Status {
  label: string;
  tone: Tone;
  /** A sentence explaining the status (tooltip and screen readers). */
  detail?: string;
}

/**
 * Nook's status dot: one small round shape for every status. Only
 * statuses use it, and its color is the only status color on screen; the
 * label next to it always says the same thing in words. In-progress
 * statuses breathe a soft halo.
 */
export function StatusLamp({ tone, className = "" }: { tone: Tone; className?: string }) {
  return <span aria-hidden="true" className={`${lampClass(tone)} ${className}`} />;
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
