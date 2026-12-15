import { motionAllowed, onMotionChange, whenVisible } from "./motion";
import { shownTheme } from "./theme";

/**
 * The light over the hero: a few soft fields of colour drifting slowly,
 * drawn small and scaled up (the CSS blurs it), so it costs almost nothing.
 * It moves only while on screen and while motion is allowed; otherwise it
 * holds one still frame.
 */

interface Field {
  x: number;
  y: number;
  r: number;
  dx: number;
  dy: number;
  phase: number;
  color: number;
}

// Pale signal cyan, ice and a hint of warm morning light; a deep teal glow
// in the dark.
const palettes = {
  light: [
    "rgba(178, 233, 243, 0.75)",
    "rgba(214, 244, 250, 0.8)",
    "rgba(255, 244, 228, 0.7)",
    "rgba(196, 238, 246, 0.55)",
  ],
  dark: [
    "rgba(22, 74, 82, 0.55)",
    "rgba(16, 52, 58, 0.5)",
    "rgba(40, 40, 38, 0.45)",
    "rgba(28, 88, 98, 0.35)",
  ],
};

const fields: Field[] = [
  { x: 0.18, y: 0.3, r: 0.38, dx: 0.06, dy: 0.04, phase: 0, color: 0 },
  { x: 0.52, y: 0.12, r: 0.42, dx: 0.05, dy: 0.05, phase: 1.7, color: 1 },
  { x: 0.82, y: 0.34, r: 0.36, dx: 0.07, dy: 0.03, phase: 3.1, color: 2 },
  { x: 0.4, y: 0.62, r: 0.3, dx: 0.04, dy: 0.06, phase: 4.4, color: 3 },
];

export function initSky(canvas: HTMLCanvasElement): void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  let visible = true;
  let frame = 0;
  const start = performance.now();

  const size = () => {
    // A quarter of the size on screen: the blur hides the pixels.
    canvas.width = Math.max(64, Math.round(canvas.clientWidth / 4));
    canvas.height = Math.max(48, Math.round(canvas.clientHeight / 4));
  };

  const draw = (now: number) => {
    const t = (now - start) / 1000;
    const { width: w, height: h } = canvas;
    const colors = palettes[shownTheme()];
    ctx.clearRect(0, 0, w, h);
    for (const f of fields) {
      const x = (f.x + Math.sin(t * 0.07 + f.phase) * f.dx) * w;
      const y = (f.y + Math.cos(t * 0.05 + f.phase) * f.dy) * h;
      const r = f.r * Math.max(w, h);
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      const color = colors[f.color] ?? "rgba(0, 0, 0, 0)";
      g.addColorStop(0, color);
      // Fade to the same colour, transparent: fading to transparent black
      // would leave a grey fringe.
      g.addColorStop(1, color.replace(/[\d.]+\)$/, "0)"));
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    }
  };

  const loop = (now: number) => {
    draw(now);
    frame = visible && motionAllowed() ? requestAnimationFrame(loop) : 0;
  };
  const restart = () => {
    cancelAnimationFrame(frame);
    frame = 0;
    if (visible && motionAllowed()) frame = requestAnimationFrame(loop);
    else draw(performance.now());
  };

  size();
  addEventListener("resize", () => {
    size();
    restart();
  });
  whenVisible(canvas, (v) => {
    visible = v;
    restart();
  });
  onMotionChange(restart);
  // The theme changed: repaint in the other palette.
  new MutationObserver(() => {
    draw(performance.now());
  }).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  restart();
}
