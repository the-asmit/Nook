import { type ReactNode, type RefObject, useEffect, useId, useRef, useState } from "react";

import { Button } from "./Button";
import { Close } from "./Icons";
import { InlineError } from "./States";

/**
 * A modal dialog on the native <dialog> element: showModal() makes the
 * rest of the page inert, keeps Tab inside and turns Escape into onClose.
 * Focus starts at initialFocus (or the first control) and returns to
 * whatever opened the dialog. Render it only while open.
 */
export function Dialog({
  title,
  description,
  onClose,
  children,
  footer,
  initialFocus,
}: {
  title: string;
  description?: ReactNode;
  onClose: () => void;
  children?: ReactNode;
  footer?: ReactNode;
  initialFocus?: RefObject<HTMLElement | null>;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descriptionId = useId();
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    dialog.showModal();
    initialFocus?.current?.focus();
    return () => {
      if (dialog.open) dialog.close();
      previous?.focus();
    };
  }, [initialFocus]);
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      className="m-auto w-[min(32rem,calc(100vw-2rem))] rounded-lg border border-line bg-surface p-0 text-fg shadow-xl backdrop:bg-black/40"
    >
      <div className="flex items-start justify-between gap-4 border-b border-line px-5 py-4">
        <div>
          <h2 id={titleId} className="text-base font-semibold">
            {title}
          </h2>
          {description ? (
            <div id={descriptionId} className="mt-1 text-muted">
              {description}
            </div>
          ) : null}
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded p-1 text-muted hover:bg-subtle hover:text-fg"
          aria-label="Close"
        >
          <Close />
        </button>
      </div>
      {children ? <div className="space-y-4 px-5 py-4">{children}</div> : null}
      {footer ? (
        <div className="flex justify-end gap-2 border-t border-line bg-subtle px-5 py-3">{footer}</div>
      ) : null}
    </dialog>
  );
}

/**
 * Asks before something consequential. With confirmText, the action stays
 * disabled until it is typed exactly (deleting an app or a workspace).
 * A failure stays in the dialog with its request ID.
 */
export function ConfirmDialog({
  title,
  children,
  confirmLabel,
  tone = "danger",
  confirmText,
  onConfirm,
  onClose,
}: {
  title: string;
  children?: ReactNode;
  confirmLabel: string;
  tone?: "danger" | "primary";
  confirmText?: string;
  onConfirm: () => Promise<unknown>;
  onClose: () => void;
}) {
  const cancel = useRef<HTMLButtonElement>(null);
  const typedRef = useRef<HTMLInputElement>(null);
  const inputId = useId();
  const [typed, setTyped] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const ready = confirmText === undefined || typed === confirmText;

  async function confirm() {
    setPending(true);
    setError(null);
    try {
      await onConfirm();
      onClose();
    } catch (e) {
      setError(e);
      setPending(false);
    }
  }

  return (
    <Dialog
      title={title}
      description={children}
      onClose={onClose}
      initialFocus={confirmText === undefined ? cancel : typedRef}
      footer={
        <>
          <Button ref={cancel} onClick={onClose} disabled={pending}>
            Cancel
          </Button>
          <Button
            variant={tone}
            disabled={!ready}
            loading={pending}
            onClick={() => {
              void confirm();
            }}
          >
            {confirmLabel}
          </Button>
        </>
      }
    >
      {confirmText !== undefined || error ? (
        <>
          {confirmText !== undefined ? (
            <div className="space-y-1.5">
              <label htmlFor={inputId} className="block text-sm">
                Type <code className="rounded bg-subtle px-1 py-0.5 font-medium">{confirmText}</code> to
                confirm.
              </label>
              <input
                ref={typedRef}
                id={inputId}
                value={typed}
                onChange={(e) => {
                  setTyped(e.target.value);
                }}
                autoComplete="off"
                spellCheck={false}
                className="h-8 w-full rounded-md border border-line-strong bg-surface px-2.5 font-mono"
              />
            </div>
          ) : null}
          {error ? <InlineError error={error} /> : null}
        </>
      ) : undefined}
    </Dialog>
  );
}
