import { CircleHelp } from "lucide-react";
import { type ReactNode, useId, useRef } from "react";

import { Icon } from "./Icon";

const gap = 8;

/**
 * Places a popover below (or above) its trigger, inside the window. Set
 * through the CSSOM, which the CSP allows; it lives on the top layer, so no
 * scrolling or clipping ancestor cuts it off.
 */
function place(layer: HTMLElement, trigger: HTMLElement, prefer: "above" | "below") {
  const t = trigger.getBoundingClientRect();
  const width = layer.offsetWidth;
  const height = layer.offsetHeight;
  const above = t.top - gap - height;
  const below = t.bottom + gap;
  const fitsBelow = below + height <= innerHeight - gap;
  const top = prefer === "above" ? (above >= gap ? above : below) : fitsBelow || above < gap ? below : above;
  const left = Math.min(Math.max(t.left + t.width / 2 - width / 2, gap), innerWidth - width - gap);
  layer.style.top = `${top}px`;
  layer.style.left = `${Math.max(left, gap)}px`;
}

/**
 * A small info button that explains one concept in place. Opens on click,
 * Enter or Space; Escape and clicking elsewhere close it.
 */
export function Help({ topic, children }: { topic: string; children: ReactNode }) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  return (
    <span className="inline-flex align-middle">
      <button
        ref={trigger}
        type="button"
        popoverTarget={id}
        aria-label={`About ${topic}`}
        className="inline-flex size-6 items-center justify-center rounded-md text-muted transition-colors hover:bg-hover hover:text-fg"
      >
        <Icon icon={CircleHelp} />
      </button>
      <span
        id={id}
        popover="auto"
        role="note"
        aria-label={`About ${topic}`}
        onToggle={(e) => {
          if (e.newState === "open" && trigger.current) place(e.currentTarget, trigger.current, "below");
        }}
        className="nook-layer fixed inset-auto m-0 w-max max-w-[min(22rem,calc(100vw-1rem))] rounded-lg border border-line bg-surface px-4 py-3 text-left text-sm font-normal whitespace-normal text-secondary shadow-float"
      >
        {children}
      </span>
    </span>
  );
}

/**
 * A short label shown above its trigger on hover and keyboard focus, and
 * hidden again by Escape. The trigger references it with
 * aria-describedby={id}.
 */
export function Tooltip({ id, text, children }: { id: string; text: string; children: ReactNode }) {
  const layer = useRef<HTMLSpanElement>(null);
  const show = (trigger: HTMLElement) => {
    if (!layer.current || layer.current.matches(":popover-open")) return;
    layer.current.showPopover();
    place(layer.current, trigger, "above");
  };
  const hide = () => {
    if (layer.current?.matches(":popover-open")) layer.current.hidePopover();
  };
  return (
    <span
      className="inline-flex"
      onPointerEnter={(e) => {
        show(e.currentTarget);
      }}
      onPointerLeave={hide}
      onFocus={(e) => {
        show(e.currentTarget);
      }}
      onBlur={hide}
      onKeyDown={(e) => {
        if (e.key === "Escape") hide();
      }}
    >
      {children}
      <span
        ref={layer}
        id={id}
        popover="manual"
        role="tooltip"
        className="nook-layer pointer-events-none fixed inset-auto m-0 rounded-md border border-line bg-surface px-2 py-1 text-xs whitespace-nowrap text-fg shadow-float"
      >
        {text}
      </span>
    </span>
  );
}
