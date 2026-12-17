import { motionAllowed, whileVisible } from "./motion";
import { part, setStatus, show } from "./scene";

/*
 * The hero's live dashboard (components/hero). Its markup is the still
 * picture: hello-go and notes-go running, hello-node asleep. On screen it
 * loops calmly through what a team sees in a day: a deploy of hello-go from
 * queued to live with its timeline filling, someone copying its address
 * (the row menu, then the toast), hello-node waking for a visitor and, after
 * a while, falling asleep again. It waits while off screen, while the tab is
 * hidden; under reduced motion it never starts.
 */

/** A timer whose waits stand still while it is paused. */
export class Clock {
  private paused = false;
  private pending: {
    resolve: () => void;
    left: number;
    since: number;
    timer?: ReturnType<typeof setTimeout> | undefined;
  } | null = null;

  /** Resolves after ms of unpaused time. */
  wait(ms: number): Promise<void> {
    return new Promise((resolve) => {
      this.pending = { resolve, left: ms, since: 0 };
      if (!this.paused) this.arm();
    });
  }

  pause(): void {
    if (this.paused) return;
    this.paused = true;
    const p = this.pending;
    if (p?.timer === undefined) return;
    clearTimeout(p.timer);
    p.timer = undefined;
    p.left = Math.max(0, p.left - (Date.now() - p.since));
  }

  resume(): void {
    if (!this.paused) return;
    this.paused = false;
    this.arm();
  }

  private arm(): void {
    const p = this.pending;
    if (!p || p.timer !== undefined) return;
    p.since = Date.now();
    p.timer = setTimeout(() => {
      this.pending = null;
      p.resolve();
    }, p.left);
  }
}

type Phase = "queued" | "building" | "deploying" | "live";
const phaseLabel: Record<Phase, string> = {
  queued: "Queued",
  building: "Building",
  deploying: "Deploying",
  live: "Live",
};

/** hello-go's newest deployment at one phase: its row, the timeline card and the "Now" figures. */
export function deployment(root: HTMLElement, n: number, phase: Phase): void {
  const live = phase === "live";
  part(root, "go-number").textContent = `#${n}`;
  part(root, "card-number").textContent = `#${n}`;
  part(root, "go-when").textContent = "just now · priya@team.example";
  setStatus(part(root, "go-latest"), live ? "live" : "busy", phaseLabel[phase]);
  setStatus(part(root, "card-status"), live ? "live" : "busy", phaseLabel[phase]);
  // While a newer deployment is on its way, the list says the app is deploying.
  setStatus(part(root, "go-status"), live ? "ok" : "busy", live ? "Running" : "Deploying");
  for (const p of Object.keys(phaseLabel)) show(part(root, `phase-${p}`), p === phase);
  show(part(root, "now-building"), phase === "building");
}

/** hello-node asleep, waking or running, and what the workspace reserves for it. */
export function helloNode(root: HTMLElement, state: "asleep" | "waking" | "running"): void {
  const asleep = state === "asleep";
  setStatus(
    part(root, "node-status"),
    asleep ? "sleep" : state === "waking" ? "busy" : "ok",
    asleep ? "Sleeping" : state === "waking" ? "Waking" : "Running",
  );
  show(part(root, "node-detail"), asleep);
  show(part(root, "node-released"), asleep);
  part(root, "node-memory").classList.toggle("text-muted", asleep);
  part(root, "node-status").closest("tr")?.classList.toggle("nook-resting", asleep);
  part(root, "count-memory").textContent = asleep ? "128 MB" : "256 MB";
  show(part(root, "usage-asleep"), asleep);
  show(part(root, "usage-awake"), !asleep);
  part(root, "now-running").textContent = asleep ? "2" : "3";
  part(root, "now-sleeping").textContent = asleep ? "1" : "0";
  const counts = part(root, "filter").querySelectorAll<HTMLElement>("button .tabular-nums");
  const [, running, sleeping] = counts;
  if (running) running.textContent = asleep ? "2" : "3";
  if (sleeping) sleeping.textContent = asleep ? "1" : "0";
}

/** Opens hello-go's row menu under its button, or closes it. */
export function rowMenu(root: HTMLElement, open: boolean, zoom = 1): void {
  const button = part(root, "go-actions");
  const menu = part(root, "menu");
  button.classList.toggle("bg-hover", open);
  if (open) {
    const layer = menu.offsetParent ?? root;
    const b = button.getBoundingClientRect();
    const l = layer.getBoundingClientRect();
    menu.style.top = `${(b.bottom - l.top) / zoom + 4}px`;
    menu.style.right = `${(l.right - b.right) / zoom}px`;
    menu.classList.remove("animate-pop-out");
    menu.classList.add("animate-pop-in");
  }
  part(root, "menu-copy").classList.remove("bg-hover", "text-fg");
  show(menu, open);
}

/** The toast, coming in or going out with the dashboard's motion. */
function toast(root: HTMLElement, visible: boolean): void {
  const t = part(root, "toast");
  t.classList.toggle("animate-toast-in", visible);
  t.classList.toggle("animate-pop-out", !visible);
  if (visible) show(t, true);
}

/** Counts the figures up from zero, as CountUp does when a page first shows them. */
function countUp(root: HTMLElement): void {
  if (typeof requestAnimationFrame !== "function") return;
  const figures: [HTMLElement, number, (n: number) => string][] = [
    [part(root, "count-apps"), 3, String],
    [part(root, "count-memory"), 128, (n) => `${n}\u00a0MB`],
  ];
  const start = performance.now();
  const tick = (now: number) => {
    const t = Math.min(1, (now - start) / 300);
    for (const [el, value, format] of figures)
      el.textContent = format(Math.round(value * (1 - (1 - t) ** 3)));
    if (t < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

/** One pass of the story, from the still picture back to it, with deployment n. */
export async function day(root: HTMLElement, clock: Clock, n: number, zoom: () => number): Promise<void> {
  await clock.wait(1500);
  deployment(root, n, "queued");
  await clock.wait(1300);
  deployment(root, n, "building");
  await clock.wait(2600);
  deployment(root, n, "deploying");
  await clock.wait(1600);
  deployment(root, n, "live");
  await clock.wait(1400);
  rowMenu(root, true, zoom());
  await clock.wait(900);
  part(root, "menu-copy").classList.add("bg-hover", "text-fg");
  await clock.wait(500);
  rowMenu(root, false);
  toast(root, true);
  await clock.wait(1500);
  helloNode(root, "waking");
  await clock.wait(1500);
  helloNode(root, "running");
  await clock.wait(1000);
  toast(root, false);
  await clock.wait(200);
  show(part(root, "toast"), false);
  await clock.wait(6000);
  helloNode(root, "asleep");
  await clock.wait(5000);
}

/** Fits the dashboard's desktop layout to the frame's width. */
function fit(frame: HTMLElement): () => number {
  let zoom = 1;
  const apply = () => {
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
    const width = parseFloat(getComputedStyle(frame).getPropertyValue("--hero-w")) * rem;
    if (!width) return;
    zoom = Math.min(1, Math.max(0.6, frame.clientWidth / width));
    frame.style.setProperty("--hero-zoom", zoom.toFixed(4));
  };
  apply();
  new ResizeObserver(apply).observe(frame);
  return () => zoom;
}

/** Wires the hero: its size always, its loop only where motion is welcome. */
export function initHero(): void {
  const root = document.querySelector<HTMLElement>("[data-hero]");
  if (!root) return;
  const zoom = fit(root);
  if (!motionAllowed()) return;
  const clock = new Clock();
  const why = { offscreen: true, hidden: document.hidden };
  const update = () => {
    if (why.offscreen || why.hidden) clock.pause();
    else clock.resume();
  };
  clock.pause();
  whileVisible(
    root,
    {
      enter: () => {
        why.offscreen = false;
        update();
      },
      leave: () => {
        why.offscreen = true;
        update();
      },
    },
    0.3,
  );
  document.addEventListener("visibilitychange", () => {
    why.hidden = document.hidden;
    update();
  });
  void (async () => {
    await clock.wait(0);
    countUp(root);
    for (let n = 9; ; n += 1) await day(root, clock, n, zoom);
  })();
}
