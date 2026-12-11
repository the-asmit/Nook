import { type RefObject, useLayoutEffect, useRef } from "react";

/** How long leaving layers stay mounted: --motion-exit in styles.css. */
export const exitMs = 150;

/** Whether the viewer asked for no motion. */
export function reducedMotion(): boolean {
  return typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Slides the selected indicator from where it was to where it is now. The
 * container holds one element marked data-indicator inside the selected
 * item; when selection moves it, it animates from its previous place (FLIP,
 * with the browser's Web Animations API: the CSP allows no inline styles).
 */
export function useSlidingIndicator(container: RefObject<HTMLElement | null>) {
  const last = useRef<{ left: number; width: number } | null>(null);
  useLayoutEffect(() => {
    const root = container.current;
    const mark = root?.querySelector<HTMLElement>("[data-indicator]");
    if (!root || !mark) {
      last.current = null;
      return;
    }
    const origin = root.getBoundingClientRect().left - root.scrollLeft;
    const box = mark.getBoundingClientRect();
    const now = { left: box.left - origin, width: box.width };
    const before = last.current;
    last.current = now;
    if (!before || before.left === now.left || now.width === 0 || reducedMotion()) return;
    const style = getComputedStyle(document.documentElement);
    mark.animate(
      [
        {
          transformOrigin: "left",
          transform: `translateX(${before.left - now.left}px) scaleX(${before.width / now.width})`,
        },
        { transformOrigin: "left", transform: "none" },
      ],
      { duration: 200, easing: style.getPropertyValue("--ease").trim() || "ease-out" },
    );
  });
}
