import { vi } from "vitest";

type Callback = (entries: { isIntersecting: boolean; intersectionRatio: number }[]) => void;

/**
 * Test doubles for the browser features jsdom lacks: a reduced-motion
 * preference the test can set, and IntersectionObserver driven by hand.
 */
export function stubBrowser(reduced = false) {
  const observed = new Map<Element, Callback>();
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      private readonly els: Element[] = [];
      constructor(private readonly cb: Callback) {}
      observe(el: Element) {
        this.els.push(el);
        observed.set(el, this.cb);
      }
      disconnect() {
        for (const el of this.els) observed.delete(el);
      }
    },
  );
  vi.stubGlobal("matchMedia", (media: string) => ({
    matches: media.includes("reduce") ? reduced : false,
    media,
    addEventListener: () => undefined,
  }));
  return {
    /** Puts an observed element on screen (wholly, or this share of it) or off it. */
    show(el: Element, visible: boolean | number = true) {
      const ratio = visible === true ? 1 : visible === false ? 0 : visible;
      observed.get(el)?.([{ isIntersecting: ratio > 0, intersectionRatio: ratio }]);
    },
    /** Whether anything still watches the element. */
    watched(el: Element) {
      return observed.has(el);
    },
  };
}

/** The element the test needs; fails the test when it is missing. */
export function must<T extends Element>(el: T | null): T {
  if (!el) throw new Error("element missing");
  return el;
}
