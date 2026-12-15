// Renders public/og.png, the link preview image (1200x630), from the
// design system's colors and Geist: `node website/scripts/og-image.mjs`
// from frontend/. Rerun after changing the headline.
import { mkdtempSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const require = createRequire(import.meta.url);
const { chromium } = require("@playwright/test");
const font = (pkg) =>
  new URL(
    `../../node_modules/@fontsource-variable/${pkg}/files/${pkg}-latin-wght-normal.woff2`,
    import.meta.url,
  ).href;
const out = fileURLToPath(new URL("../public/og.png", import.meta.url));

const html = `<!doctype html><html><head><style>
@font-face { font-family: Geist; src: url(${font("geist")}); font-weight: 100 900; }
@font-face { font-family: Geist Mono; src: url(${font("geist-mono")}); font-weight: 100 900; }
html, body { margin: 0; width: 1200px; height: 630px; background: #0a0a0a; color: #f5f5f5; font-family: Geist; }
body { position: relative; overflow: hidden; }
body::before { content: ""; position: absolute; inset: 0; background: radial-gradient(55% 80% at 12% 0%, rgba(80, 205, 225, 0.14), transparent 70%); }
.wrap { position: relative; padding: 72px 80px; height: 100%; box-sizing: border-box; display: flex; flex-direction: column; }
.brand { display: flex; align-items: center; gap: 14px; font-size: 30px; font-weight: 600; letter-spacing: -0.02em; }
h1 { margin: 64px 0 0; font-size: 72px; line-height: 1.05; font-weight: 600; letter-spacing: -0.035em; max-width: 900px; }
.bar { margin-top: auto; display: flex; gap: 8px; align-items: center; }
.seg { height: 12px; border-radius: 6px; }
.legend { margin-top: 18px; display: flex; gap: 28px; font: 22px Geist Mono; color: #a3a3a3; }
.legend b { color: #f5f5f5; font-weight: 500; }
.live { color: #50d2e6; }
</style></head><body><div class="wrap">
<div class="brand"><svg width="44" height="44" viewBox="0 0 24 24"><rect width="24" height="24" rx="6.5" fill="#f5f5f5"/><path d="M9.5 19.5v-6.25a3.75 3.75 0 0 1 7.5 0v6.25z" fill="#0a0a0a"/><path d="M4.75 9.25v-2.5a2 2 0 0 1 2-2h2.5" fill="none" stroke="#0a0a0a" stroke-width="1.6" stroke-linecap="round"/></svg>Nook</div>
<h1>Your team’s internal tools, on your own servers.</h1>
<div class="bar"><div class="seg" style="width:24px;background:#3a3a3a"></div><div class="seg" style="width:820px;background:#a3a3a3"></div><div class="seg" style="width:120px;background:#f5f5f5"></div><div class="seg" style="width:60px;background:#50d2e6;box-shadow:0 0 24px rgba(80,210,230,.6)"></div></div>
<div class="legend"><span>Queued <b>0 s</b></span><span>Building <b>44 s</b></span><span>Deploying <b>2 s</b></span><span class="live">Live</span></div>
</div></body></html>`;

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
// From a file, so the page may load the font files next to it.
const file = join(mkdtempSync(join(tmpdir(), "nook-og-")), "og.html");
writeFileSync(file, html);
await page.goto(pathToFileURL(file).href);
await page.evaluate(() => document.fonts.ready);
await page.screenshot({ path: out });
await browser.close();
console.log("wrote", out);
