import { type ReactNode, type RefObject, useId, useRef, useState } from "react";

import { Button } from "./Button";
import { Icon, X } from "./Icon";
import { Modal } from "./Modal";
import { InlineError } from "./States";

/** A modal dialog with a title, a close button and a footer for its actions. */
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
  const titleId = useId();
  const descriptionId = useId();
  return (
    <Modal
      labelledBy={titleId}
      describedBy={description ? descriptionId : undefined}
      onClose={onClose}
      initialFocus={initialFocus}
      className="nook-gloss m-auto w-[min(32rem,calc(100vw-2rem))] overscroll-contain rounded-xl p-0 text-fg"
    >
      <div className="flex items-start justify-between gap-4 px-6 pt-5 pb-4">
        <div>
          <h2 id={titleId} className="text-lg font-semibold tracking-heading">
            {title}
          </h2>
          {description ? (
            <div id={descriptionId} className="mt-1 text-base text-secondary">
              {description}
            </div>
          ) : null}
        </div>
        <button
          type="button"
          onClick={onClose}
          className="-mt-1 -mr-2 inline-flex size-8 items-center justify-center rounded-md text-muted transition-colors duration-150 hover:bg-hover hover:text-fg"
          aria-label="Close"
        >
          <Icon icon={X} />
        </button>
      </div>
      {children ? <div className="space-y-4 px-6 pb-5">{children}</div> : null}
      {footer ? (
        <div data-dialog-footer className="flex justify-end gap-2 border-t border-line px-6 py-4">
          {footer}
        </div>
      ) : null}
    </Modal>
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
              <label htmlFor={inputId} className="block text-sm text-fg">
                Type <code className="rounded-sm bg-raised px-1 py-0.5 font-mono">{confirmText}</code> to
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
                className="h-9 w-full rounded-md border border-line-strong bg-surface px-3 font-mono text-sm"
              />
            </div>
          ) : null}
          {error ? <InlineError error={error} /> : null}
        </>
      ) : undefined}
    </Dialog>
  );
}
