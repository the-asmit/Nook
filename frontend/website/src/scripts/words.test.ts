import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { must, stubBrowser } from "../test/dom";

describe("initWords", () => {
  beforeEach(() => {
    vi.resetModules();
    document.body.innerHTML = `<h2 data-words>
      Deploy a folder.   Get a private address.
    </h2>`;
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("keeps the line's text and lights every word without motion", async () => {
    stubBrowser(true);
    const { initWords } = await import("./words");
    initWords();
    const line = must(document.querySelector("h2"));
    expect(line.textContent).toBe("Deploy a folder. Get a private address.");
    const words = line.querySelectorAll(".site-word");
    expect(words).toHaveLength(7);
    expect(line.querySelectorAll(".site-word.is-lit")).toHaveLength(7);
  });

  it("lights words by how far the line has scrolled in", async () => {
    stubBrowser();
    vi.stubGlobal("innerHeight", 1000);
    const { initWords } = await import("./words");
    const line = must(document.querySelector("h2"));
    // A quarter of the way from the bottom of the window to its middle.
    line.getBoundingClientRect = () => ({ top: 875 }) as DOMRect;
    initWords();
    expect(line.querySelectorAll(".site-word.is-lit")).toHaveLength(2);
  });
});
