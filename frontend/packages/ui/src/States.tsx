import { TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";

import { type ArtName, EmptyArt } from "./Art";
import { Button } from "./Button";
import { Icon } from "./Icon";

/** A placeholder block in the shape of what is loading (it breathes slowly while it waits). */
export function Skeleton({ className = "" }: { className?: string }) {
  return <span aria-hidden="true" className={`block animate-skeleton rounded-sm bg-raised ${className}`} />;
}

/** A table-shaped placeholder while a list loads, announced once. */
export function SkeletonTable({
  rows = 4,
  columns = 4,
  label,
}: {
  rows?: number;
  columns?: number;
  label: string;
}) {
  return (
    <div
      role="status"
      aria-label={label}
      className="animate-fade-in overflow-hidden rounded-lg border border-line bg-surface shadow-card"
    >
      <div className="flex h-10 items-center gap-8 border-b border-line px-4">
        {Array.from({ length: columns }, (_, c) => (
          <Skeleton key={c} className="h-3 w-20" />
        ))}
      </div>
      {Array.from({ length: rows }, (_, r) => (
        <div key={r} className="flex h-14 items-center gap-8 border-b border-line px-4 last:border-b-0">
          {Array.from({ length: columns }, (_, c) => (
            <Skeleton key={c} className={`h-3.5 ${c === 0 ? "w-32" : "w-24"}`} />
          ))}
        </div>
      ))}
      <span className="sr-only">{label}</span>
    </div>
  );
}

/** A panel-shaped placeholder for detail views. */
export function SkeletonPanel({ label, lines = 3 }: { label: string; lines?: number }) {
  return (
    <div
      role="status"
      aria-label={label}
      className="animate-fade-in rounded-lg border border-line bg-surface px-5 py-5 shadow-card"
    >
      <Skeleton className="h-4 w-40" />
      <div className="mt-6 grid gap-5 sm:grid-cols-3">
        {Array.from({ length: lines * 3 }, (_, i) => (
          <div key={i} className="space-y-2">
            <Skeleton className="h-3 w-16" />
            <Skeleton className="h-4 w-28" />
          </div>
        ))}
      </div>
      <span className="sr-only">{label}</span>
    </div>
  );
}

/**
 * An empty list: a line drawing of what belongs here, what is missing and
 * the next step to fill it (a command, a button or a sentence).
 */
export function EmptyState({
  title,
  children,
  action,
  art = "search",
}: {
  title: string;
  children?: ReactNode;
  action?: ReactNode;
  /** The drawing (Art.tsx). */
  art?: ArtName;
}) {
  return (
    <div className="animate-fade-in rounded-lg border border-line bg-surface px-6 py-12 shadow-card">
      <div className="mx-auto max-w-xl text-center">
        <EmptyArt name={art} className="mx-auto mb-4" />
        <p className="text-base font-semibold text-fg">{title}</p>
        {children ? <div className="mt-2 space-y-4 text-base text-secondary">{children}</div> : null}
        {action ? <div className="mt-6 flex justify-center">{action}</div> : null}
      </div>
    </div>
  );
}

function describe(error: unknown): { message: string; requestId: string } {
  const message =
    error instanceof Error ? error.message : "Something went wrong. Please try again in a moment.";
  const id = (error as { requestId?: unknown } | null)?.requestId;
  return { message, requestId: typeof id === "string" ? id : "" };
}

/** What a failed request said, with its request ID for support. */
export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const { message, requestId } = describe(error);
  return (
    <div
      role="alert"
      className="animate-fade-in flex gap-3 rounded-lg border border-bad/30 bg-bad-surface px-4 py-4"
    >
      <Icon icon={TriangleAlert} className="mt-1 text-bad" />
      <div className="min-w-0 flex-1">
        <p className="text-base text-fg">{message}</p>
        {requestId ? (
          <p className="mt-1 text-sm text-secondary">
            Request ID <code className="select-all font-mono">{requestId}</code>
          </p>
        ) : null}
      </div>
      {onRetry ? (
        <Button size="sm" onClick={onRetry}>
          Try again
        </Button>
      ) : null}
    </div>
  );
}

/** An error inside a form or dialog. */
export function InlineError({ error }: { error: unknown }) {
  if (!error) return null;
  const { message, requestId } = describe(error);
  return (
    <p role="alert" className="text-sm text-bad">
      {message}
      {requestId ? <span className="ml-1 text-secondary">(request {requestId})</span> : null}
    </p>
  );
}

/**
 * A warning about the state of things (not an error): a token that never
 * expires, an app allowed to run as root. Flush sits at the top of a
 * panel, above its content.
 */
export function Notice({ children, flush = false }: { children: ReactNode; flush?: boolean }) {
  return (
    <div
      className={`flex gap-3 bg-warn-surface text-sm text-fg ${
        flush ? "border-b border-line px-5 py-3" : "rounded-lg border border-line px-4 py-3"
      }`}
    >
      <Icon icon={TriangleAlert} className="mt-0.5 text-warn" />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
