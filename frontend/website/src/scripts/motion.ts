/**
 * Whether the page may move. Off when the visitor asked for reduced motion
 * or pressed "Pause motion" (WCAG 2.2.2: anything that moves on its own for
 * more than five seconds can be paused). Every animated part asks here and
 * listens for changes, so one button stops all of them.
 */

const listeners = new Set<(allowed: boolean) => void>();
const query = matchMedia("(prefers-reduced-motion: reduce)");
let paused = false;

export function motionAllowed(): boolean {
  return !paused && !query.matches;
}

/** Calls back with the new answer whenever it changes. */
export function onMotionChange(listener: (allowed: boolean) => void): void {
  listeners.add(listener);
}

function changed() {
  const allowed = motionAllowed();
  document.documentElement.toggleAttribute("data-motion-paused", !allowed);
  for (const l of listeners) l(allowed);
}

query.addEventListener("change", changed);

/** Wires the "Pause motion" buttons ([data-motion-toggle]). */
export function initMotionToggle(): void {
  const buttons = document.querySelectorAll<HTMLButtonElement>("[data-motion-toggle]");
  const render = () => {
    for (const b of buttons) {
      b.hidden = query.matches; // nothing moves anyway
      b.setAttribute("aria-pressed", String(paused));
      b.textContent = paused ? "Play motion" : "Pause motion";
    }
  };
  for (const b of buttons) {
    b.addEventListener("click", () => {
      paused = !paused;
      render();
      changed();
    });
  }
  query.addEventListener("change", render);
  render();
  changed();
}

/** Runs a callback whenever the element enters or leaves the screen. */
export function whenVisible(el: Element, onChange: (visible: boolean) => void): void {
  new IntersectionObserver(
    (entries) => {
      for (const e of entries) onChange(e.isIntersecting);
    },
    { threshold: 0.2 },
  ).observe(el);
}
