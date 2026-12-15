import { describe, expect, it } from "vitest";

import { show } from "./demos";

function cycle() {
  document.body.innerHTML = `
    <div data-cycle data-phases="running,sleeping,waking">
      <div data-resting="sleeping"></div>
      <p data-when="running">Running</p>
      <p data-when="sleeping" hidden>Sleeping</p>
      <ol><li data-phase-step="running">serves</li><li data-phase-step="sleeping waking">rests</li></ol>
    </div>`;
  const el = document.querySelector<HTMLElement>("[data-cycle]");
  if (!el) throw new Error("no cycle in the fixture");
  return el;
}

describe("cycling demos", () => {
  it("shows the parts of the current phase and marks its step with the nook corner", () => {
    const c = cycle();
    show(c, "sleeping");
    expect(c.dataset["phase"]).toBe("sleeping");
    expect(c.querySelector('[data-when="running"]')).toHaveProperty("hidden", true);
    expect(c.querySelector('[data-when="sleeping"]')).toHaveProperty("hidden", false);
    const [first, second] = Array.from(c.querySelectorAll("li"));
    expect(first?.classList.contains("is-current")).toBe(false);
    expect(second?.classList.contains("is-current")).toBe(true);
    expect(second?.classList.contains("nook-corner")).toBe(true);
    expect(c.querySelector("[data-resting]")?.classList.contains("nook-resting")).toBe(true);
  });

  it("wakes the resting row when the phase moves on", () => {
    const c = cycle();
    show(c, "sleeping");
    show(c, "waking");
    expect(c.querySelector("[data-resting]")?.classList.contains("nook-resting")).toBe(false);
    expect(c.querySelector('[data-when="sleeping"]')).toHaveProperty("hidden", true);
  });
});
