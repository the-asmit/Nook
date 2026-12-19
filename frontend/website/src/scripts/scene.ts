import { lampClass, type Tone } from "@nook/ui/tones";

import { motionAllowed, whileVisible } from "./motion";

/**
 * The illustrations are small scenes made of the dashboard's real pieces.
 * Each one explains a single thing by changing a few states in order. It
 * plays when it scrolls into view and rests on its last state, so nothing
 * moves for more than five seconds on its own (WCAG 2.2.2); once it has
 * left the screen it resets, and plays again when the visitor comes back.
 * Under reduced motion it shows its still picture instead, and the markup
 * itself is that picture, so the page reads the same without scripts.
 */
export interface Scene {
  /** Puts the scene in its first state. */
  start(root: HTMLElement): void;
  /** Each step runs this many milliseconds after the one before. */
  steps: [number, (root: HTMLElement) => void][];
  /** The one state that explains the scene best, shown without motion. */
  still(root: HTMLElement): void;
}

/** Scenes may run this long at most, so they never need a pause button. */
export const longestScene = 5000;

/** How long a scene runs, start to last step. */
export function duration(scene: Scene): number {
  return scene.steps.reduce((sum, [ms]) => sum + ms, 0);
}

/** Plays a scene from the start; a newer play of the same root cancels it. */
const plays = new WeakMap<HTMLElement, number>();
export function play(root: HTMLElement, scene: Scene): void {
  const mine = (plays.get(root) ?? 0) + 1;
  plays.set(root, mine);
  root.dataset["playing"] = "";
  scene.start(root);
  let at = 0;
  scene.steps.forEach(([ms, step], i) => {
    at += ms;
    setTimeout(() => {
      if (plays.get(root) !== mine) return;
      step(root);
      if (i === scene.steps.length - 1) delete root.dataset["playing"];
    }, at);
  });
}

/** Cancels a scene's pending steps. */
function stop(root: HTMLElement): void {
  plays.set(root, (plays.get(root) ?? 0) + 1);
  delete root.dataset["playing"];
}

/** Wires every [data-scene] root on the page to its scene. */
export function initScenes(scenes: Record<string, Scene>): void {
  for (const root of document.querySelectorAll<HTMLElement>("[data-scene]")) {
    const scene = scenes[root.dataset["scene"] ?? ""];
    if (!scene) continue;
    if (!motionAllowed()) {
      scene.still(root);
      continue;
    }
    scene.start(root);
    whileVisible(root, {
      enter: () => {
        play(root, scene);
      },
      leave: () => {
        stop(root);
        scene.start(root);
      },
    });
  }
}

/* Small helpers the scenes share. */

/** The element of a scene by its data-part name; a missing part is a bug in the markup. */
export function part(root: ParentNode, name: string): HTMLElement {
  const el = root.querySelector<HTMLElement>(`[data-part="${name}"]`);
  if (!el) throw new Error(`scene part ${name} is missing`);
  return el;
}

/** Sets a status (a dot and its label, as StatusLabel draws them). */
export function setStatus(el: HTMLElement, tone: Tone, label: string): void {
  const lamp = el.querySelector<HTMLElement>(':scope > [aria-hidden="true"]');
  if (lamp) lamp.className = lampClass(tone);
  const text = el.querySelector<HTMLElement>("[data-label]");
  if (text) text.textContent = label;
}

/** Shows or hides an element with the page's fade (opacity only). */
export function show(el: HTMLElement, visible: boolean): void {
  el.classList.toggle("is-hidden", !visible);
}
