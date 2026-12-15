import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { must, stubBrowser } from "../test/dom";

const niche = (state: string) => `<g class="niche" data-state="${state}"></g>`;

// Two machines as the page draws them: worker-1 runs two apps, worker-2
// has room for three.
const failover = `
  <section data-failover>
    <figure><span data-machine-status><span data-machine-dot class="bg-ok"></span><span data-machine-label>Ready</span></span>
      <svg data-niches="failover">${niche("awake")}${niche("awake")}${niche("asleep")}</svg></figure>
    <figure><svg data-niches="failover">${niche("awake")}${niche("asleep")}${niche("asleep")}${niche("asleep")}</svg></figure>
    <p data-failover-status>still</p>
  </section>`;

const states = (svg: Element) =>
  Array.from(svg.querySelectorAll<SVGGElement>(".niche")).map((n) => n.dataset["state"]);

describe("niches", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    document.body.innerHTML = "";
  });

  it("moves the dead machine's apps to the other one", async () => {
    const browser = stubBrowser();
    document.body.innerHTML = failover;
    const { initNiches } = await import("./niches");
    initNiches();
    const section = must(document.querySelector("[data-failover]"));
    const [first, second] = Array.from(section.querySelectorAll("svg"));
    browser.show(section);

    expect(section.getAttribute("data-phase")).toBe("ready");
    await vi.advanceTimersByTimeAsync(2200);
    expect(section.getAttribute("data-phase")).toBe("dead");
    expect(must(section.querySelector("[data-machine-label]")).textContent).toBe("Dead");
    expect(states(must(first ?? null))).toEqual(["lost", "lost", "lost"]);

    await vi.advanceTimersByTimeAsync(1400 + 2 * 260 + 900);
    // Its two running apps now run in two of the free niches.
    expect(states(must(second ?? null))).toEqual(["awake", "awake", "awake", "asleep"]);
    expect(must(section.querySelector("[data-failover-status]")).textContent).toBe(
      "Its apps run on the other machine.",
    );
  });

  it("returns to the still picture as soon as motion is paused", async () => {
    const browser = stubBrowser();
    document.body.innerHTML = `<button data-motion-toggle></button>${failover}`;
    const { initMotionToggle } = await import("./motion");
    const { initNiches } = await import("./niches");
    initMotionToggle();
    initNiches();
    const section = must(document.querySelector("[data-failover]"));
    const [first, second] = Array.from(section.querySelectorAll("svg"));
    browser.show(section);
    await vi.advanceTimersByTimeAsync(2200 + 1400 + 100);
    expect(section.getAttribute("data-phase")).toBe("dead");

    must(document.querySelector("button")).click();
    await vi.advanceTimersByTimeAsync(5000);
    expect(section.getAttribute("data-phase")).toBe("ready");
    expect(must(section.querySelector("[data-machine-label]")).textContent).toBe("Ready");
    expect(states(must(first ?? null))).toEqual(["awake", "awake", "asleep"]);
    expect(states(must(second ?? null))).toEqual(["awake", "asleep", "asleep", "asleep"]);
  });

  it("keeps an ambient wall at the share it started with, and still without motion", async () => {
    const browser = stubBrowser();
    document.body.innerHTML = `<svg data-niches="ambient">${niche("awake")}${niche("awake")}${Array.from({ length: 8 }, () => niche("asleep")).join("")}</svg>`;
    const { initNiches } = await import("./niches");
    initNiches();
    const wall = must(document.querySelector("svg"));
    const lit = () => states(wall).filter((s) => s !== "asleep").length;

    // Off screen nothing changes.
    await vi.advanceTimersByTimeAsync(6000);
    expect(lit()).toBe(2);

    browser.show(wall);
    const before = states(wall).join();
    for (let i = 0; i < 10; i++) {
      await vi.advanceTimersByTimeAsync(1500);
      expect(lit()).toBeLessThanOrEqual(3);
      expect(lit()).toBeGreaterThanOrEqual(2);
    }
    expect(states(wall).join()).not.toBe(before);
  });

  it("does not move under reduced motion", async () => {
    const browser = stubBrowser(true);
    document.body.innerHTML = failover;
    const { initNiches } = await import("./niches");
    initNiches();
    const section = must(document.querySelector("[data-failover]"));
    browser.show(section);
    await vi.advanceTimersByTimeAsync(10000);
    expect(section.hasAttribute("data-phase")).toBe(false);
    expect(must(section.querySelector("[data-failover-status]")).textContent).toBe("still");
  });
});
