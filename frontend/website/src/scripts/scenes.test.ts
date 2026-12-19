import { describe, expect, it } from "vitest";

import { duration, longestScene, type Scene } from "./scene";
import { scenes } from "./scenes";

// Each scene's parts as the markup has them; status parts hold a dot and
// a label like StatusLabel.
const statuses = [
  "status",
  "node",
  "moved-oncall-rota",
  "moved-team-wiki",
  "lost-oncall-rota",
  "lost-team-wiki",
  "d10-status",
  "d9-status",
];
const parts: Record<string, string[]> = {
  deploy: ["l1", "l2", "l3", "l4", "l5"],
  sleep: ["status", "detail", "memory", "row", "total", "bar-awake", "bar-asleep", "chip"],
  access: ["input", "grant", "empty", "row", "guest", "denied", "app"],
  failover: ["node", "beat", "lost-oncall-rota", "lost-team-wiki", "moved-oncall-rota", "moved-team-wiki"],
  backups: ["strip", "age"],
  rollback: ["d10", "d10-status", "d9-status", "rollback"],
};

function fixture(name: string): HTMLElement {
  const root = document.createElement("div");
  root.dataset["scene"] = name;
  for (const p of parts[name] ?? []) {
    const el = document.createElement("span");
    el.dataset["part"] = p;
    if (statuses.includes(p)) el.innerHTML = `<span aria-hidden="true"></span><span data-label></span>`;
    if (p === "strip") el.innerHTML = "<span></span>".repeat(12);
    root.append(el);
  }
  return root;
}

/** The parts' state, ignoring empty class attributes left by toggles. */
const state = (root: HTMLElement) => root.innerHTML.replaceAll(' class=""', "");

/** Runs the scene's first steps (all of them by default) on a fresh fixture. */
function run(name: string, scene: Scene, steps = scene.steps.length): string {
  const root = fixture(name);
  scene.start(root);
  for (const [, step] of scene.steps.slice(0, steps)) step(root);
  return state(root);
}

function still(name: string, scene: Scene): string {
  const root = fixture(name);
  scene.still(root);
  return state(root);
}

describe("access", () => {
  it("types the same address the grant then shows", () => {
    const root = fixture("access");
    const guest = root.querySelector<HTMLElement>('[data-part="guest"]');
    if (!guest) throw new Error("no guest part");
    guest.textContent = "kim@auditors.example";
    const access = scenes["access"];
    if (!access) throw new Error("no access scene");
    access.start(root);
    for (const [, step] of access.steps.slice(0, 3)) step(root);
    expect(root.querySelector('[data-part="input"]')?.textContent).toBe("kim@auditors.example");
  });
});

describe("scenes", () => {
  it.each(Object.entries(scenes))("%s runs in under five seconds", (_, scene) => {
    expect(duration(scene)).toBeGreaterThan(0);
    expect(duration(scene)).toBeLessThan(longestScene);
  });

  it.each(Object.entries(scenes))("%s finds every part it changes", (name, scene) => {
    expect(() => run(name, scene)).not.toThrow();
    expect(() => still(name, scene)).not.toThrow();
  });

  // The still picture is where each scene ends.
  it.each(Object.keys(scenes))("%s rests where its still picture is", (name) => {
    const scene = scenes[name];
    if (!scene) throw new Error(name);
    expect(run(name, scene)).toBe(still(name, scene));
  });

  it("sleep ends with the app asleep and its memory released", () => {
    const scene = scenes["sleep"];
    if (!scene) throw new Error("sleep");
    const root = fixture("sleep");
    scene.start(root);
    expect(root.querySelector('[data-part="status"] [data-label]')?.textContent).toBe("Running");
    expect(root.querySelector('[data-part="total"]')?.textContent).toBe("256 MB");
    for (const [, step] of scene.steps) step(root);
    expect(root.querySelector('[data-part="status"] [data-label]')?.textContent).toBe("Sleeping");
    expect(root.querySelector('[data-part="memory"]')?.textContent).toBe("Released while asleep");
    expect(root.querySelector('[data-part="total"]')?.textContent).toBe("128 MB");
  });
});
