import { type ReactNode, type RefObject, useEffect, useRef } from "react";

import { useLeaving } from "./Presence";

/**
 * A modal layer on the native <dialog> element: showModal() makes the rest
 * of the page inert, keeps Tab inside and turns Escape into onClose. Focus
 * starts at initialFocus (or the first control) and returns to whatever
 * opened it. Inside a Presence it closes at once for keyboard and screen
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
    initialFocus?.current?.focus();
    return () => {
      if (dialog.open) dialog.close();
      previous?.focus();
    };
  }, [initialFocus, leaving]);
  return (
    <dialog
      ref={ref}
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
      className={`nook-layer ${className}`}
    >
      {children}
    </dialog>
  );
}
