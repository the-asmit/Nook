import { describe, expect, it } from "vitest";

import css from "./styles.css?raw";

/** The colors a theme block defines, by token. */
function colors(block: string): Map<string, string> {
  const matches = block.matchAll(/(--[a-z-]+): (#[0-9a-f]{6}|rgb[^;]+);/g);
  return new Map(Array.from(matches, (m) => [m[1] ?? "", m[2] ?? ""]));
}

const [first = "", rest = ""] = css.split("@media (prefers-color-scheme: dark)");
const [systemBlock = "", after = ""] = rest.split(':root[data-theme="dark"]');
const light = colors(first);
const systemDark = colors(systemBlock);
const chosenDark = colors(after.slice(0, after.indexOf("}")));

function luminance(hex: string): number {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(theme: Map<string, string>, a: string, b: string): number {
  const [x, y] = [luminance(theme.get(a) ?? ""), luminance(theme.get(b) ?? "")];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

describe("theme tokens", () => {
  it("reads the stylesheet", () => {
    expect(light.size).toBeGreaterThan(25);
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
      for (const l of ["--ok", "--busy", "--sleep", "--warn", "--bad", "--fail", "--off", "--focus"]) {
        expect(contrast(theme, l, s), `${l} on ${s}`).toBeGreaterThanOrEqual(3);
      }
    }
  });
});
