import { describe, expect, it } from "vitest";

import css from "./styles.css?raw";

/** The colors a theme block defines, by token (opaque OKLCH colors only). */
function colors(block: string): Map<string, string> {
  const matches = block.matchAll(/(--[a-z-]+): (oklch\([^)]*\));/g);
  return new Map(Array.from(matches, (m) => [m[1] ?? "", m[2] ?? ""]));
}

const [first = "", rest = ""] = css.split("@media (prefers-color-scheme: dark)");
const [systemBlock = "", after = ""] = rest.split(':root[data-theme="dark"]');
const light = colors(first);
const systemDark = colors(systemBlock);
const chosenDark = colors(after.slice(0, after.indexOf("}")));

/**
 * The relative luminance (WCAG) of an OKLCH color: OKLCH to OKLab to
 * linear sRGB (Björn Ottosson's matrices), clipped to the sRGB gamut.
 */
function luminance(color: string): number {
  const m = /oklch\(([\d.]+) ([\d.]+) ([\d.]+)/.exec(color);
  if (!m) throw new Error(`not an OKLCH color: ${color}`);
  const [L, C, h] = [Number(m[1]), Number(m[2]), (Number(m[3]) * Math.PI) / 180];
  const a = C * Math.cos(h);
  const b = C * Math.sin(h);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const mm = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const clip = (v: number) => Math.min(1, Math.max(0, v));
  const r = clip(4.0767416621 * l - 3.3077115913 * mm + 0.2309699292 * s);
  const g = clip(-1.2684380046 * l + 2.6097574011 * mm - 0.3413193965 * s);
  const bl = clip(-0.0041960863 * l - 0.7034186147 * mm + 1.707614701 * s);
  return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
}

function contrast(theme: Map<string, string>, a: string, b: string): number {
  const [x, y] = [luminance(theme.get(a) ?? ""), luminance(theme.get(b) ?? "")];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

describe("theme tokens", () => {
  it("reads the stylesheet", () => {
    expect(light.size).toBeGreaterThan(30);
  });
  it("defines colors only in OKLCH", () => {
    expect(css).not.toMatch(/#[0-9a-f]{3,8}\b|rgb\(/i);
  });
  it("defines every light color in dark too", () => {
    expect(Array.from(systemDark.keys()).sort()).toEqual(Array.from(light.keys()).sort());
  });
  it("is the same dark theme whether the system or the viewer chose it", () => {
    expect(Object.fromEntries(chosenDark)).toEqual(Object.fromEntries(systemDark));
  });
});

describe.each([
  ["light", light],
  ["system dark", systemDark],
  ["chosen dark", chosenDark],
])("%s contrast (WCAG AA)", (_, theme) => {
  const surfaces = ["--canvas", "--sidebar", "--surface", "--raised", "--hover"];
  it("reads text at 4.5:1 on every surface", () => {
    for (const s of surfaces) {
      for (const t of ["--fg", "--secondary", "--muted", "--link"]) {
        expect(contrast(theme, t, s), `${t} on ${s}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });
  it("reads button labels at 4.5:1", () => {
    for (const b of ["--primary", "--primary-hover"]) {
      expect(contrast(theme, "--primary-fg", b), b).toBeGreaterThanOrEqual(4.5);
    }
    for (const b of ["--accent", "--accent-hover"]) {
      expect(contrast(theme, "--accent-fg", b), b).toBeGreaterThanOrEqual(4.5);
    }
    expect(contrast(theme, "--bad-fg", "--bad")).toBeGreaterThanOrEqual(4.5);
  });
  it("shows the sign-out button's icon at 3:1 on its tint", () => {
    expect(contrast(theme, "--bad", "--bad-surface")).toBeGreaterThanOrEqual(3);
  });
  it("shows lamps and focus rings at 3:1", () => {
    for (const s of surfaces) {
      for (const l of [
        "--ok",
        "--busy",
        "--sleep",
        "--warn",
        "--bad",
        "--fail",
        "--off",
        "--focus",
        "--accent",
      ]) {
        expect(contrast(theme, l, s), `${l} on ${s}`).toBeGreaterThanOrEqual(3);
      }
    }
  });
});
