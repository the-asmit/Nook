/**
 * Whether the page may animate: not when the visitor asked for reduced
 * motion. Read each time, so a change of the setting applies to the next
 * illustration that plays.
 */
export function motionAllowed(): boolean {
  return !matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Calls back once, the first time at least `share` of the element is on
 * screen.
 */
export function onceVisible(el: Element, callback: () => void, share = 0.4): void {
  const observer = new IntersectionObserver(
    (entries) => {
      if (entries.some((e) => e.isIntersecting)) {
        observer.disconnect();
        callback();
      }
    },
    { threshold: share },
  );
  observer.observe(el);
}
