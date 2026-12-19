import { motionAllowed, whileVisible } from "./motion";
import { part, setStatus, show } from "./scene";

/*
 * The hero's live dashboard (components/hero). Its markup is the still
 * picture: leave-tracker and invoice-review running, room-booking asleep.
 * On screen it plays twice through what a team sees in a day: a new
 * deployment of leave-tracker from queued to live with its timeline filling
 * (the app stays Running: the old version serves until the new one is
 * live), someone copying its address (the row menu, then the toast),
 * room-booking waking for a visitor and, after a while, falling asleep
 * again. Then it rests on that calm picture until the visitor scrolls away
 * and comes back. It waits while off screen or the tab is hidden; under
 * reduced motion it never starts.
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

/** leave-tracker's newest deployment at one phase: its row, the timeline card and the "Now" figures. */
export function deployment(root: HTMLElement, n: number, phase: Phase): void {
  const live = phase === "live";
  part(root, "deploy-number").textContent = `#${n}`;
  part(root, "card-number").textContent = `#${n}`;
  part(root, "deploy-when").textContent = "just now · priya@team.example";
  setStatus(part(root, "deploy-latest"), live ? "live" : "busy", phaseLabel[phase]);
  setStatus(part(root, "card-status"), live ? "live" : "busy", phaseLabel[phase]);
  for (const p of Object.keys(phaseLabel)) show(part(root, `phase-${p}`), p === phase);
  show(part(root, "now-building"), phase === "building");
}

/** room-booking asleep, waking or running, and what the workspace reserves for it. */
export function roomBooking(root: HTMLElement, state: "asleep" | "waking" | "running"): void {
  const asleep = state === "asleep";
  setStatus(
    part(root, "wake-status"),
    asleep ? "sleep" : state === "waking" ? "busy" : "ok",
    asleep ? "Sleeping" : state === "waking" ? "Waking" : "Running",
  );
  show(part(root, "wake-detail"), asleep);
  show(part(root, "wake-released"), asleep);
  part(root, "wake-memory").classList.toggle("text-muted", asleep);
  part(root, "wake-status").closest("tr")?.classList.toggle("nook-resting", asleep);
  part(root, "count-memory").textContent = asleep ? "384\u00a0MB" : "512\u00a0MB";
  show(part(root, "usage-asleep"), asleep);
  show(part(root, "usage-awake"), !asleep);
  part(root, "now-running").textContent = asleep ? "2" : "3";
  part(root, "now-sleeping").textContent = asleep ? "1" : "0";
  const counts = part(root, "filter").querySelectorAll<HTMLElement>("button .tabular-nums");
  const [, running, sleeping] = counts;
  if (running) running.textContent = asleep ? "2" : "3";
  if (sleeping) sleeping.textContent = asleep ? "1" : "0";
}

/** Opens leave-tracker's row menu under its button, or closes it. */
export function rowMenu(root: HTMLElement, open: boolean, zoom = 1): void {
  const button = part(root, "deploy-actions");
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
    [part(root, "count-memory"), 384, (n) => `${n}\u00a0MB`],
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
  roomBooking(root, "waking");
  await clock.wait(1500);
  roomBooking(root, "running");
  await clock.wait(1000);
  toast(root, false);
  await clock.wait(200);
  show(part(root, "toast"), false);
  await clock.wait(6000);
  roomBooking(root, "asleep");
  await clock.wait(5000);
}

/** How many times the story plays each time the hero comes into view. */
export const passes = 2;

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
  // Two passes, then rest on the still picture; coming back plays it again.
  let n = 9;
  let playing = false;
  let counted = false;
  const play = async () => {
    if (playing) return;
    playing = true;
    await clock.wait(0);
    if (!counted) countUp(root);
    counted = true;
    for (let pass = 0; pass < passes; pass += 1) await day(root, clock, n++, zoom);
    playing = false;
  };
  whileVisible(
    root,
    {
      enter: () => {
        why.offscreen = false;
        update();
        void play();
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
}
