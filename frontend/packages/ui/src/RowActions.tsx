import { Button } from "./Button";
import { Ellipsis, Icon } from "./Icon";
import { Menu } from "./Menu";

/** One action on a table row. */
export interface RowAction {
  /** The visible label, a verb: "Edit", "Drain", "Remove". */
  label: string;
  /** What screen readers hear; defaults to "<label> <row name>". */
  accessibleLabel?: string;
  onSelect: () => void;
  /** Destructive (removes, revokes, disables): shown in the danger style. */
  danger?: boolean;
  loading?: boolean;
  /** Unavailable right now; disabledReason says why (shown on hover). */
  disabled?: boolean;
  disabledReason?: string;
}

const maxButtons = 2;

/**
 * The actions of one table row, the same everywhere: up to two small
 * outlined buttons, destructive ones in the danger style; with more, all
 * of them move into one "More actions" menu so rows stay one line high.
 */
export function RowActions({ name, actions }: { name: string; actions: RowAction[] }) {
  if (actions.length === 0) return null;
  if (actions.length > maxButtons) {
    return (
      <div data-row-actions className="flex justify-end">
        <Menu
          label={`Actions for ${name}`}
          menuClassName="min-w-40"
          iconButton
          buttonClassName="inline-flex size-8 items-center justify-center rounded-md border border-line-strong bg-surface text-secondary transition-colors duration-150 hover:bg-hover hover:text-fg"
          button={<Icon icon={Ellipsis} />}
          items={actions.map((a) => ({
            kind: "action" as const,
            label: a.label,
            onSelect: a.onSelect,
            tone: a.danger ? ("danger" as const) : undefined,
            disabled: a.disabled,
          }))}
        />
      </div>
    );
  }
  return (
    <div data-row-actions className="flex justify-end gap-2">
      {actions.map((a) => (
        <Button
          key={a.label}
          size="sm"
          variant={a.danger ? "danger-outline" : "secondary"}
          aria-label={a.accessibleLabel ?? `${a.label} ${name}`}
          loading={a.loading}
          disabled={a.disabled}
          title={a.disabled ? a.disabledReason : undefined}
          onClick={a.onSelect}
        >
          {a.label}
        </Button>
      ))}
    </div>
  );
}
