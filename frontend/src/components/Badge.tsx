import type { ReactNode } from "react";

import type { Status, Tone } from "../lib/status";

const tones: Record<Tone, string> = {
  success: "bg-success-soft text-success",
  warning: "bg-warning-soft text-warning",
  danger: "bg-danger-soft text-danger",
  info: "bg-info-soft text-info",
  neutral: "bg-neutral-soft text-neutral",
};

const dots: Record<Tone, string> = {
  success: "bg-success",
  warning: "bg-warning",
  danger: "bg-danger",
  info: "bg-info",
  neutral: "bg-neutral",
};

/** A status pill with a colored dot; the detail is its tooltip and accessible description. */
export function StatusBadge({ status }: { status: Status }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap ${tones[status.tone]}`}
      title={status.detail}
    >
      <span aria-hidden="true" className={`size-1.5 rounded-full ${dots[status.tone]}`} />
      {status.label}
      {status.detail ? <span className="sr-only">: {status.detail}</span> : null}
    </span>
  );
}

/** A quiet label such as a role or "secret". */
export function Tag({ children, tone = "neutral" }: { children: ReactNode; tone?: Tone }) {
  return (
    <span className={`inline-flex items-center rounded px-1.5 py-0.5 text-xs font-medium ${tones[tone]}`}>
      {children}
    </span>
  );
}
