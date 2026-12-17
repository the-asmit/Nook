import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { must, stubBrowser } from "../test/dom";
import { duration, initScenes, longestScene, type Scene, setStatus } from "./scene";

// A two-step scene that writes its progress into the root.
const log: string[] = [];
const scene: Scene = {
  start(root) {
    root.dataset["at"] = "start";
    log.push("start");
  },
  steps: [
    [100, (root) => (root.dataset["at"] = "one")],
    [200, (root) => (root.dataset["at"] = "two")],
  ],
  still(root) {
    root.dataset["at"] = "still";
    log.push("still");
  },
};

const at = () => must(document.querySelector<HTMLElement>("[data-scene]")).dataset["at"];

describe("initScenes", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    log.length = 0;
    document.body.innerHTML = `<div data-scene="demo"></div>`;
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("plays when the scene comes into view and rests on its last step", async () => {
    const browser = stubBrowser();
    initScenes({ demo: scene });
    const root = must(document.querySelector("[data-scene]"));
    expect(at()).toBe("start");
    await vi.advanceTimersByTimeAsync(1000);
    expect(at()).toBe("start");

    // A sliver on screen is not enough.
    browser.show(root, 0.1);
    await vi.advanceTimersByTimeAsync(400);
    expect(at()).toBe("start");

    browser.show(root);
    await vi.advanceTimersByTimeAsync(100);
    expect(at()).toBe("one");
    await vi.advanceTimersByTimeAsync(200);
    expect(at()).toBe("two");
    expect(root.hasAttribute("data-playing")).toBe(false);
  });

  it("resets when it leaves the screen and plays again when it comes back", async () => {
    const browser = stubBrowser();
    initScenes({ demo: scene });
    const root = must(document.querySelector("[data-scene]"));
    browser.show(root);
    await vi.advanceTimersByTimeAsync(150);
    expect(at()).toBe("one");

    // Scrolled away mid-play: back to the start, and the pending step never lands.
    browser.show(root, false);
    expect(at()).toBe("start");
    await vi.advanceTimersByTimeAsync(500);
    expect(at()).toBe("start");

    browser.show(root);
    await vi.advanceTimersByTimeAsync(300);
    expect(at()).toBe("two");
    expect(browser.watched(root)).toBe(true);
  });

  it("shows the still picture under reduced motion and never plays", async () => {
    const browser = stubBrowser(true);
    initScenes({ demo: scene });
    const root = must(document.querySelector("[data-scene]"));
    browser.show(root);
    await vi.advanceTimersByTimeAsync(1000);
    expect(at()).toBe("still");
    expect(log).toEqual(["still"]);
    expect(browser.watched(root)).toBe(false);
  });

  it("leaves unknown scenes alone", () => {
    stubBrowser();
    document.body.innerHTML = `<div data-scene="other"></div>`;
    initScenes({ demo: scene });
    expect(log).toEqual([]);
  });
});

describe("duration", () => {
  it("adds up the steps", () => {
    expect(duration(scene)).toBe(300);
    expect(longestScene).toBe(5000);
  });
});

describe("setStatus", () => {
  it("changes the dot's tone and the label, as StatusLamp draws them", () => {
    document.body.innerHTML = `<span><span aria-hidden="true" class="bg-ok"></span><span data-label>Running</span></span>`;
    const el = must(document.querySelector("span"));
    setStatus(el, "sleep", "Sleeping");
    const lamp = must(el.querySelector('[aria-hidden="true"]'));
    expect(lamp.className).toContain("bg-sleep");
    expect(lamp.className).toContain("nook-dot-rest");
    expect(lamp.className).not.toContain("bg-ok");
    expect(must(el.querySelector("[data-label]")).textContent).toBe("Sleeping");
  });
});
