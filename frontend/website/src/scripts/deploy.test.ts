import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { must, stubBrowser } from "../test/dom";

const markup = `<button data-motion-toggle></button>
  <div data-deploy data-state="lit">${Array.from({ length: 4 }, (_, i) => `<p data-deploy-step>${i}</p>`).join("")}</div>`;

describe("initDeploy", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.useFakeTimers();
    document.body.innerHTML = markup;
    // jsdom has no Web Animations.
    for (const p of document.querySelectorAll("p")) p.getAnimations = () => [];
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  const pending = () => document.querySelectorAll(".is-pending").length;

  it("reveals the steps in order once on screen", async () => {
    const browser = stubBrowser();
    const { initDeploy } = await import("./deploy");
    initDeploy();
    const el = must(document.querySelector<HTMLElement>("[data-deploy]"));
    browser.show(el);
    expect(pending()).toBe(4);
    expect(el.dataset["state"]).toBe("dark");
    await vi.advanceTimersByTimeAsync(500);
    expect(pending()).toBe(3);
    await vi.advanceTimersByTimeAsync(5000);
    expect(pending()).toBe(0);
    expect(el.dataset["state"]).toBe("lit");
  });

  it("shows the finished picture when paused or scrolled away mid-play", async () => {
    const browser = stubBrowser();
    const { initMotionToggle } = await import("./motion");
    const { initDeploy } = await import("./deploy");
    initMotionToggle();
    initDeploy();
    const el = must(document.querySelector<HTMLElement>("[data-deploy]"));
    browser.show(el);
    await vi.advanceTimersByTimeAsync(600);
    browser.show(el, false);
    expect(pending()).toBe(0);
    expect(el.dataset["state"]).toBe("lit");

    browser.show(el);
    expect(pending()).toBe(4);
    must(document.querySelector("button")).click();
    expect(pending()).toBe(0);
    await vi.advanceTimersByTimeAsync(5000);
    expect(pending()).toBe(0);
  });
});
