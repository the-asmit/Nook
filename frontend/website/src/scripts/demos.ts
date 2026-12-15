/**
 * The home page's demos. Without scripts, and under reduced motion, every
 * demo is a still picture with all its lines and steps visible; motion only
 * adds the order in which things happen.
 *
 * - [data-demo] plays its [data-step] children in order (each waits its
 *   data-delay in ms) once it scrolls into view, then offers "Play again".
 * - [data-cycle] steps through data-phases (data-durations in ms) while it
 *   is on screen: [data-when] parts show in their phases, the step list
 *   marks the current phase (with the nook corner), [data-resting] rows
 *   rest while the app sleeps.
 */

const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const wait = (ms: number) =>
  new Promise<void>((done) => {
    setTimeout(done, ms);
  });

function whenVisible(el: Element, onChange: (visible: boolean) => void) {
  new IntersectionObserver(
    (entries) => {
      for (const e of entries) onChange(e.isIntersecting);
    },
    { threshold: 0.35 },
  ).observe(el);
}

async function play(demo: HTMLElement) {
  const steps = Array.from(demo.querySelectorAll<HTMLElement>("[data-step]"));
  const replay = demo.querySelector<HTMLButtonElement>("[data-replay]");
  if (replay) replay.hidden = true;
  for (const s of steps) s.classList.remove("is-shown");
  for (const s of steps) {
    await wait(Number(s.dataset["delay"] ?? "200"));
    s.classList.add("is-shown");
    // Bars inside (the deploy timeline) grow when their step appears.
    for (const a of s.getAnimations({ subtree: true })) {
      a.cancel();
      a.play();
    }
  }
  if (replay) replay.hidden = false;
}

function initSequence(demo: HTMLElement) {
  if (reduced()) return;
  demo.classList.add("is-playing");
  let started = false;
  whenVisible(demo, (visible) => {
    if (visible && !started) {
      started = true;
      void play(demo);
    }
  });
  demo.querySelector("[data-replay]")?.addEventListener("click", () => void play(demo));
}

/** Shows one phase of a cycling demo (exported for tests). */
export function show(cycle: HTMLElement, phase: string) {
  cycle.dataset["phase"] = phase;
  for (const el of cycle.querySelectorAll<HTMLElement>("[data-when]")) {
    el.hidden = !(el.dataset["when"] ?? "").split(" ").includes(phase);
  }
  for (const li of cycle.querySelectorAll<HTMLElement>("[data-phase-step]")) {
    const current = (li.dataset["phaseStep"] ?? "").split(" ").includes(phase);
    li.classList.toggle("is-current", current);
    li.classList.toggle("nook-corner", current);
  }
  for (const row of cycle.querySelectorAll<HTMLElement>("[data-resting]")) {
    row.classList.toggle("nook-resting", (row.dataset["resting"] ?? "").split(" ").includes(phase));
  }
}

function initCycle(cycle: HTMLElement) {
  const phases = (cycle.dataset["phases"] ?? "").split(",");
  const durations = (cycle.dataset["durations"] ?? "").split(",").map(Number);
  if (phases.length < 2 || reduced()) return;
  let visible = false;
  let running = false;
  const loop = async () => {
    running = true;
    let i = 0;
    while (visible) {
      show(cycle, phases[i] ?? "");
      await wait(durations[i] ?? 2000);
      i = (i + 1) % phases.length;
    }
    running = false;
  };
  whenVisible(cycle, (v) => {
    visible = v;
    if (v && !running) void loop();
  });
}

export function initDemos() {
  for (const d of document.querySelectorAll<HTMLElement>("[data-demo]")) initSequence(d);
  for (const c of document.querySelectorAll<HTMLElement>("[data-cycle]")) initCycle(c);
}

/** Sections fade in as they scroll into view (not under reduced motion). */
export function initReveal() {
  if (reduced()) return;
  for (const el of document.querySelectorAll<HTMLElement>(".site-reveal")) {
    const box = el.getBoundingClientRect();
    if (box.top < innerHeight) continue; // already on screen: no flash
    el.classList.add("is-waiting");
    whenVisible(el, (v) => {
      if (v) el.classList.remove("is-waiting");
    });
  }
}
