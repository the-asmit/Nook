import { useRef } from "react";

import { Button } from "./Button";
import { CommandBlock } from "./Copy";
import { Dialog } from "./Dialog";

/**
 * Shows a newly issued secret exactly once. It exists only in this
 * dialog's props: closing it drops the value, and nothing is stored.
 */
export function SecretReveal({
  title,
  secret,
  label,
  note,
  onClose,
}: {
  title: string;
  secret: string;
  label: string;
  note: string;
  onClose: () => void;
}) {
  const done = useRef<HTMLButtonElement>(null);
  return (
    <Dialog
      title={title}
      description={note}
      onClose={onClose}
      initialFocus={done}
      footer={
        <Button ref={done} variant="primary" onClick={onClose}>
          Done
        </Button>
      }
    >
      <div className="space-y-2">
        <p className="text-sm font-medium text-fg">{label}</p>
        <CommandBlock command={secret} label={`Copy ${label.toLowerCase()}`} />
        <p className="text-sm text-secondary">You will not be able to see it again.</p>
      </div>
    </Dialog>
  );
}
