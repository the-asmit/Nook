/**
 * Whether the page may animate: not when the visitor asked for reduced
 * motion. Read each time, so a change of the setting applies to the next
 * illustration that plays.
 */
export function motionAllowed(): boolean {
  return !matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Calls enter each time at least `share` of the element comes on screen,
 * and leave each time it has gone off screen entirely after that, so an
 * illustration plays again when the visitor scrolls back to it.
 */
export function whileVisible(
  el: Element,
  { enter, leave }: { enter: () => void; leave?: () => void },
  share = 0.4,
): void {
  let shown = false;
  const observer = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        if (!shown && e.isIntersecting && e.intersectionRatio >= share) {
          shown = true;
          enter();
        } else if (shown && !e.isIntersecting) {
          shown = false;
          leave?.();
        }
      }
    },
    { threshold: [0, share] },
  );
  observer.observe(el);
}
