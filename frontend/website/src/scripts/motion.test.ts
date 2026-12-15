import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { must, stubBrowser } from "../test/dom";

describe("motion", () => {
  beforeEach(() => {
    vi.resetModules();
    document.body.innerHTML = `<button data-motion-toggle>Pause motion</button>`;
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    document.documentElement.removeAttribute("data-motion-paused");
  });

  it("pauses and plays everything from one button", async () => {
    stubBrowser();
    const m = await import("./motion");
    const heard: boolean[] = [];
    m.onMotionChange((a) => heard.push(a));
    m.initMotionToggle();
    const button = must(document.querySelector("button"));
    expect(m.motionAllowed()).toBe(true);
    expect(button.getAttribute("aria-pressed")).toBe("false");

    button.click();
    expect(m.motionAllowed()).toBe(false);
    expect(button.textContent).toBe("Play motion");
    expect(button.getAttribute("aria-pressed")).toBe("true");
    expect(document.documentElement.hasAttribute("data-motion-paused")).toBe(true);

    button.click();
    expect(m.motionAllowed()).toBe(true);
    expect(document.documentElement.hasAttribute("data-motion-paused")).toBe(false);
    expect(heard).toEqual([true, false, true]);
  });

  it("stays still and hides the button under reduced motion", async () => {
    stubBrowser(true);
    const m = await import("./motion");
    m.initMotionToggle();
    expect(m.motionAllowed()).toBe(false);
    expect(must(document.querySelector("button")).hidden).toBe(true);
  });
});
