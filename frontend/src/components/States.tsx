import type { ReactNode } from "react";

import { ApiError } from "../api/client";
import { Button, Spinner } from "./Button";
import { Alert } from "./Icons";

/** Shown while data loads; announced to screen readers once. */
export function Loading({ label = "Loading" }: { label?: string }) {
  return (
    <div role="status" className="flex items-center gap-2 py-10 text-muted justify-center">
      <Spinner />
      <span>{label}…</span>
    </div>
  );
}

/** Explains why a list is empty and what to do about it. */
export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="rounded-lg border border-dashed border-line-strong px-6 py-10 text-center">
      <p className="font-medium text-fg">{title}</p>
      {children ? <div className="mt-2 text-muted space-y-3">{children}</div> : null}
    </div>
  );
}

/** What a failed request said, with its request ID for support. */
export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const message =
    error instanceof Error ? error.message : "Something went wrong. Please try again in a moment.";
  const requestId = error instanceof ApiError ? error.requestId : "";
  return (
    <div
      role="alert"
      className="flex gap-3 rounded-lg border border-danger/30 bg-danger-soft px-4 py-3 text-fg"
    >
      <Alert className="mt-0.5 text-danger" />
      <div className="min-w-0 flex-1 space-y-1">
        <p className="font-medium">{message}</p>
        {requestId ? (
          <p className="text-xs text-muted">
            Request ID <code className="select-all">{requestId}</code>
          </p>
        ) : null}
      </div>
      {onRetry ? (
        <Button size="sm" onClick={onRetry}>
          Retry
        </Button>
      ) : null}
    </div>
  );
}

/** An error inline in a form or dialog. */
export function InlineError({ error }: { error: unknown }) {
  if (!error) return null;
  const message = error instanceof Error ? error.message : "The request failed.";
  const requestId = error instanceof ApiError ? error.requestId : "";
  return (
    <p role="alert" className="text-sm text-danger">
      {message}
      {requestId ? <span className="ml-1 text-xs text-muted">(request {requestId})</span> : null}
    </p>
  );
}
