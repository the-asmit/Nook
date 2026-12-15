import { motionAllowed, onMotionChange, whenVisible } from "./motion";

/**
 * The deploy niche plays once it is on screen: the command, the statuses,
 * the timeline growing to the live line, the private address, and the
 * niche lighting up. It replays each time it comes back into view. Without
 * motion it is the finished picture.
 */
export function initDeploy(): void {
  for (const el of document.querySelectorAll<HTMLElement>("[data-deploy]")) {
    const steps = Array.from(el.querySelectorAll<HTMLElement>("[data-deploy-step]"));
    let token = 0;
    const finish = () => {
      el.dataset["state"] = "lit";
      for (const s of steps) s.classList.remove("is-pending");
    };
    const play = async () => {
      const mine = ++token;
      el.dataset["state"] = "dark";
      for (const s of steps) s.classList.add("is-pending");
      const delays = [500, 450, 700, 900, 500, 350, 500];
      for (let i = 0; i < steps.length; i++) {
        await new Promise((done) => setTimeout(done, delays[i] ?? 400));
        if (mine !== token) return;
        const s = steps[i];
        if (!s) continue;
        s.classList.remove("is-pending");
        // The timeline grows when its step appears.
        for (const a of s.getAnimations({ subtree: true })) {
          a.cancel();
          a.play();
        }
        if (i === steps.length - 2) el.dataset["state"] = "lit";
      }
    };
    whenVisible(el, (v) => {
      if (v && motionAllowed()) void play();
      else if (!v) {
        // Off screen it rests finished, so it never stays half drawn.
        token++;
        finish();
      }
    });
    onMotionChange((allowed) => {
      if (!allowed) {
        token++;
        finish();
      }
    });
  }
}
