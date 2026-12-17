// Paints the soft sky behind the hero and the install panel, in both
// themes, into src/assets/sky-light.webp and sky-dark.webp:
// `node website/scripts/sky-image.mjs` from frontend/. The picture is
// seeded, so a rerun paints the same sky. Pale signal cyan and ice with a
// little warm morning light; a deep teal night in the dark theme.
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { chromium } = require("@playwright/test");
const sharp = require("sharp");

const width = 2400;
const height = 1400;

const themes = {
  light: {
    base: "#f6fafb",
    // Cloud bands: [x, y, spread, color, dabs].
    bands: [
      [0.12, 0.18, 0.32, "150, 214, 232", 70],
      [0.5, 0.08, 0.36, "186, 230, 242", 70],
      [0.86, 0.22, 0.3, "132, 204, 226", 70],
      [0.3, 0.55, 0.3, "255, 236, 214", 50],
      [0.74, 0.62, 0.34, "255, 243, 228", 50],
      [0.55, 0.4, 0.42, "214, 240, 248", 60],
      // White cloud light across the middle.
      [0.38, 0.3, 0.4, "255, 255, 255", 40],
      [0.8, 0.44, 0.3, "255, 255, 255", 30],
    ],
    alpha: 0.2,
    grain: "0, 60, 80",
    grainAlpha: 0.05,
  },
  dark: {
    base: "#0d1113",
    bands: [
      [0.14, 0.16, 0.32, "20, 86, 100", 70],
      [0.52, 0.06, 0.36, "16, 64, 76", 70],
      [0.86, 0.24, 0.3, "24, 100, 116", 70],
      [0.7, 0.6, 0.34, "14, 48, 58", 50],
      [0.55, 0.38, 0.42, "18, 58, 70", 60],
    ],
    alpha: 0.22,
    grain: "180, 230, 240",
    grainAlpha: 0.04,
  },
};

const page = (t) => `<!doctype html><html><head><style>
html, body { margin: 0; width: ${width}px; height: ${height}px; background: ${t.base}; overflow: hidden; }
canvas { position: absolute; inset: 0; }
/* Painted past the edges, so the brush never tears the border. */
#paint { inset: -10%; width: 120%; height: 120%; }
#paint { filter: url(#brush) blur(6px); }
</style></head><body>
<svg width="0" height="0" aria-hidden="true"><filter id="brush" x="-10%" y="-10%" width="120%" height="120%">
  <feTurbulence type="fractalNoise" baseFrequency="0.004 0.009" numOctaves="4" seed="7" />
  <feDisplacementMap in="SourceGraphic" scale="140" xChannelSelector="R" yChannelSelector="G" />
</filter></svg>
<canvas id="paint" width="${width * 1.2}" height="${height * 1.2}"></canvas>
<canvas id="grain" width="${width}" height="${height}"></canvas>
<script>
const t = ${JSON.stringify(t)};
let s = 20261217;
const rand = () => ((s = (s * 16807) % 2147483647) / 2147483647);
const paint = document.getElementById("paint").getContext("2d");
for (const [bx, by, spread, rgb, dabs] of t.bands) {
  for (let i = 0; i < dabs; i++) {
    // Dabs cluster around the band's centre, wider than tall, like clouds.
    const x = (0.1 + bx + (rand() - 0.5) * spread * 1.6) * ${width};
    const y = (0.1 + by + (rand() - 0.5) * spread * 0.7) * ${height};
    const r = (0.05 + rand() * 0.12) * ${width};
    const g = paint.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, "rgba(" + rgb + ", " + t.alpha + ")");
    g.addColorStop(1, "rgba(" + rgb + ", 0)");
    paint.fillStyle = g;
    paint.beginPath();
    paint.ellipse(x, y, r * 1.6, r * 0.8, (rand() - 0.5) * 0.5, 0, Math.PI * 2);
    paint.fill();
  }
}
// A fine paper grain, so the sky reads as painted rather than rendered.
const grain = document.getElementById("grain").getContext("2d");
const img = grain.createImageData(${width}, ${height});
const [gr, gg, gb] = t.grain.split(",").map(Number);
for (let i = 0; i < img.data.length; i += 4) {
  img.data[i] = gr; img.data[i + 1] = gg; img.data[i + 2] = gb;
  img.data[i + 3] = rand() * 255 * t.grainAlpha;
}
grain.putImageData(img, 0, 0);
</script></body></html>`;

const browser = await chromium.launch();
for (const [name, t] of Object.entries(themes)) {
  const tab = await browser.newPage({ viewport: { width, height } });
  await tab.setContent(page(t));
  const png = await tab.screenshot();
  const out = fileURLToPath(new URL(`../src/assets/sky-${name}.webp`, import.meta.url));
  await sharp(png).webp({ quality: 82 }).toFile(out);
  console.log("wrote", out);
  await tab.close();
}
await browser.close();
