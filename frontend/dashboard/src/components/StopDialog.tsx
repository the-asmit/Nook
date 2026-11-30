import { ConfirmDialog } from "@nook/ui";

/** Asks before stopping an app (its page and the command palette). */
export function StopDialog({
  slug,
  onConfirm,
  onClose,
}: {
  slug: string;
  onConfirm: () => Promise<unknown>;
  onClose: () => void;
}) {
  return (
    <ConfirmDialog title={`Stop ${slug}?`} confirmLabel="Stop app" onConfirm={onConfirm} onClose={onClose}>
      Visitors see an error page until someone starts it again. Its deployments and settings stay.
    </ConfirmDialog>
  );
}
