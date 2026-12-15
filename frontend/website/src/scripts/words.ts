import { motionAllowed, onMotionChange } from "./motion";

/**
 * Lines marked data-words light up word by word as they scroll into place:
 * each word goes from faint to full as the line travels from the bottom of
 * the window to its middle. Screen readers read the line as it is (the
 * words are wrapped once, the text is unchanged); without motion every word
 * is shown in full.
 */
export function initWords(): void {
  const lines = Array.from(document.querySelectorAll<HTMLElement>("[data-words]"));
  for (const line of lines) {
    const words = line.textContent.trim().split(/\s+/);
    line.textContent = "";
    words.forEach((w, i) => {
      const span = document.createElement("span");
      span.className = "site-word";
      span.textContent = w;
      line.append(span);
      if (i < words.length - 1) line.append(" ");
    });
  }
  let queued = false;
  const paint = () => {
    queued = false;
    const allowed = motionAllowed();
    for (const line of lines) {
      const spans = Array.from(line.querySelectorAll<HTMLElement>(".site-word"));
      const box = line.getBoundingClientRect();
      // 0 when the line's top enters at the bottom, 1 at the middle.
      const p = allowed ? Math.min(1, Math.max(0, (innerHeight - box.top) / (innerHeight * 0.5))) : 1;
      spans.forEach((s, i) => {
        s.classList.toggle("is-lit", p * spans.length > i);
      });
    }
  };
  const queue = () => {
    if (!queued) {
      queued = true;
      requestAnimationFrame(paint);
    }
  };
  addEventListener("scroll", queue, { passive: true });
  addEventListener("resize", queue);
  onMotionChange(queue);
  paint();
}
