import { motionAllowed, onMotionChange, whenVisible } from "./motion";

/**
 * The dashboard recordings loop silently while on screen and while motion
 * is allowed; otherwise they show their poster or hold still. They start
 * after the recording's blank first moment (data-start) and loop back
 * there. The window's own button pauses just them.
 */
export function initVideo(): void {
  for (const win of document.querySelectorAll<HTMLElement>("[data-product-window]")) {
    const videos = Array.from(win.querySelectorAll<HTMLVideoElement>("video"));
    const toggle = win.querySelector<HTMLButtonElement>("[data-video-toggle]");
    let visible = false;
    let stopped = false;
    const shown = () => videos.find((v) => v.offsetParent !== null);
    const update = () => {
      const play = visible && motionAllowed() && !stopped;
      for (const v of videos) {
        if (play && v === shown()) {
          if (v.currentTime < Number(v.dataset["start"] ?? "0"))
            v.currentTime = Number(v.dataset["start"] ?? "0");
          void v.play().catch(() => {
            // Autoplay refused: the poster stays, which is fine.
          });
        } else v.pause();
      }
      if (toggle) {
        toggle.hidden = !motionAllowed();
        toggle.textContent = stopped ? "Play" : "Pause";
        toggle.setAttribute("aria-label", stopped ? "Play the recording" : "Pause the recording");
      }
    };
    for (const v of videos) {
      v.addEventListener("ended", () => {
        v.currentTime = Number(v.dataset["start"] ?? "0");
        update();
      });
    }
    toggle?.addEventListener("click", () => {
      stopped = !stopped;
      update();
    });
    whenVisible(win, (v) => {
      visible = v;
      update();
    });
    onMotionChange(update);
    // A theme switch shows the other recording: play that one instead.
    new MutationObserver(update).observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });
  }
}
