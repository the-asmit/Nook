import { motionAllowed, onMotionChange, whenVisible } from "./motion";

/**
 * Brings the walls of niches to life. An "ambient" wall lets visits wake a
 * resting niche (it pulses in the accent, then lights) and lets idle ones
 * rest again, keeping about the share it started with. A "failover" pair
 * plays its sequence: the first machine goes dark, its lit apps start on
 * the second. Nothing moves off screen or without motion.
 */

const random = <T>(list: T[]): T | undefined => list[Math.floor(Math.random() * list.length)];

function niches(svg: Element, state: string): SVGGElement[] {
  return Array.from(svg.querySelectorAll<SVGGElement>(`.niche[data-state="${state}"]`));
}

function initAmbient(svg: SVGSVGElement) {
  const target = niches(svg, "awake").length;
  let visible = false;
  let timer = 0;
  const tick = () => {
    const sleeping = random(niches(svg, "asleep"));
    if (sleeping) {
      sleeping.dataset["state"] = "waking";
      setTimeout(() => {
        sleeping.dataset["state"] = "awake";
      }, 1100);
    }
    const awake = niches(svg, "awake");
    if (awake.length >= target) {
      const idle = random(awake);
      if (idle) idle.dataset["state"] = "asleep";
    }
  };
  const update = () => {
    clearInterval(timer);
    if (visible && motionAllowed()) timer = window.setInterval(tick, 1500);
  };
  whenVisible(svg, (v) => {
    visible = v;
    update();
  });
  onMotionChange(update);
}

/** The failover sequence, on a section holding two walls (data-failover). */
function initFailover(section: HTMLElement) {
  const [first, second] = Array.from(section.querySelectorAll<SVGSVGElement>("[data-niches]"));
  const status = section.querySelector<HTMLElement>("[data-failover-status]");
  if (!first || !second) return;
  const initial = (svg: SVGSVGElement) =>
    Array.from(svg.querySelectorAll<SVGGElement>(".niche")).map((n) => n.dataset["state"] ?? "asleep");
  const firstStart = initial(first);
  const secondStart = initial(second);
  let visible = false;
  let running = false;
  const wait = (ms: number) =>
    new Promise<void>((done) => {
      setTimeout(done, ms);
    });
  const set = (svg: SVGSVGElement, states: string[]) => {
    Array.from(svg.querySelectorAll<SVGGElement>(".niche")).forEach((n, i) => {
      n.dataset["state"] = states[i] ?? "asleep";
    });
  };
  const say = (text: string) => {
    if (status) status.textContent = text;
  };
  // The first machine's own status: ready, then dead.
  const machine = section.querySelector<HTMLElement>("[data-machine-status]");
  const mark = (dead: boolean) => {
    machine?.querySelector("[data-machine-dot]")?.classList.toggle("bg-bad", dead);
    machine?.querySelector("[data-machine-dot]")?.classList.toggle("bg-ok", !dead);
    const label = machine?.querySelector("[data-machine-label]");
    if (label) label.textContent = dead ? "Dead" : "Ready";
  };
  const going = () => visible && motionAllowed();
  // Niches still settling from waking to lit; a reset cancels them.
  let settling: number[] = [];
  const reset = () => {
    for (const t of settling) clearTimeout(t);
    settling = [];
    set(first, firstStart);
    set(second, secondStart);
    section.dataset["phase"] = "ready";
    mark(false);
  };
  const play = async () => {
    running = true;
    while (going()) {
      reset();
      say("Both machines are ready.");
      await wait(2200);
      if (!going()) break;
      section.dataset["phase"] = "dead";
      mark(true);
      say("The first machine stopped answering.");
      const lost = niches(first, "awake");
      for (const n of Array.from(first.querySelectorAll<SVGGElement>(".niche"))) n.dataset["state"] = "lost";
      await wait(1400);
      if (!going()) break;
      // Its running apps start on the other machine, one after another.
      const free = niches(second, "asleep");
      for (let i = 0; i < lost.length && i < free.length; i++) {
        const n = free[i];
        if (!n) continue;
        n.dataset["state"] = "waking";
        await wait(260);
        if (!going()) break;
        const settle = n;
        settling.push(
          window.setTimeout(() => {
            settle.dataset["state"] = "awake";
          }, 900),
        );
      }
      if (!going()) break;
      say("Its apps run on the other machine.");
      await wait(3600);
    }
    // Paused or off screen: hold the still picture, both machines ready.
    reset();
    say("When a machine stops answering, its apps start on the others.");
    running = false;
  };
  const update = () => {
    if (visible && motionAllowed() && !running) void play();
  };
  whenVisible(section, (v) => {
    visible = v;
    update();
  });
  onMotionChange(update);
}

export function initNiches(): void {
  for (const svg of document.querySelectorAll<SVGSVGElement>('[data-niches="ambient"]')) initAmbient(svg);
  for (const section of document.querySelectorAll<HTMLElement>("[data-failover]")) initFailover(section);
}
