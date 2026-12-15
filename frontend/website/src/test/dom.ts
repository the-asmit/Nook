import { vi } from "vitest";

/**
 * Test doubles for the browser features jsdom lacks: a reduced-motion
 * preference the test can set, and IntersectionObserver driven by hand.
 */
export function stubBrowser(reduced = false) {
  const observed = new Map<Element, (entries: { isIntersecting: boolean }[]) => void>();
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      constructor(private readonly cb: (entries: { isIntersecting: boolean }[]) => void) {}
      observe(el: Element) {
        observed.set(el, this.cb);
      }
    },
  );
  vi.stubGlobal("matchMedia", (media: string) => ({
    matches: media.includes("reduce") ? reduced : false,
    media,
    addEventListener: () => undefined,
  }));
  return {
    /** Puts an observed element on or off screen. */
    show(el: Element, visible = true) {
      observed.get(el)?.([{ isIntersecting: visible }]);
    },
  };
}

/** The element the test needs; fails the test when it is missing. */
export function must<T extends Element>(el: T | null): T {
  if (!el) throw new Error("element missing");
  return el;
}
