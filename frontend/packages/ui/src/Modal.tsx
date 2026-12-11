import { type ReactNode, type RefObject, useEffect, useRef } from "react";

import { useLeaving } from "./Presence";

const fields = 'input:not([type="hidden"]):not(:disabled), select:not(:disabled), textarea:not(:disabled)';

/**
 * Where focus starts: initialFocus, else the first field, else the first
 * action in the footer, else the dialog itself. Never the close button,
 * which the browser would pick (it comes first in the document).
 */
function startingPoint(dialog: HTMLDialogElement, initialFocus?: RefObject<HTMLElement | null>): HTMLElement {
  return (
    initialFocus?.current ??
    dialog.querySelector<HTMLElement>(fields) ??
    dialog.querySelector<HTMLElement>("[data-dialog-footer] button:not(:disabled)") ??
    dialog
  );
}

/**
 * A modal layer on the native <dialog> element: showModal() makes the rest
 * of the page inert, keeps Tab inside and turns Escape into onClose. Focus
 * starts at initialFocus (or the first field, see startingPoint) and
 * returns to whatever opened it. Inside a Presence it closes at once for keyboard and screen
 * readers, and fades out visually.
 */
export function Modal({
  label,
  labelledBy,
  describedBy,
  onClose,
  initialFocus,
  dismissOnBackdrop = false,
  className,
  children,
}: {
  label?: string;
  labelledBy?: string;
  describedBy?: string | undefined;
  onClose: () => void;
  initialFocus?: RefObject<HTMLElement | null> | undefined;
  dismissOnBackdrop?: boolean;
  className: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const leaving = useLeaving();
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog || leaving) return;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    dialog.showModal();
    startingPoint(dialog, initialFocus).focus();
    return () => {
      if (dialog.open) dialog.close();
      previous?.focus();
    };
  }, [initialFocus, leaving]);
  return (
    <dialog
      ref={ref}
      tabIndex={-1}
      inert={leaving}
      aria-label={label}
      aria-labelledby={labelledBy}
      aria-describedby={describedBy}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (dismissOnBackdrop && e.target === e.currentTarget) onClose();
      }}
      className={`nook-layer focus-visible:outline-none ${className}`}
    >
      {children}
    </dialog>
  );
}
