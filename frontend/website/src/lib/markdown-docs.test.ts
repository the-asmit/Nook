import { describe, expect, it } from "vitest";

import { exampleAppsDomain, exampleDashboardDomain } from "../../site.config.mjs";
import { codeBlock, codeLabel } from "./markdown-docs.mjs";
import { fill } from "./placeholders.mjs";

const code = (properties: Record<string, unknown>, meta?: string) => ({
  type: "element",
  tagName: "code",
  properties,
  children: [],
  data: meta ? { meta } : undefined,
});

describe("codeLabel", () => {
  it("prefers a title, then the language's name, then the raw language", () => {
    expect(codeLabel(code({ className: ["language-toml"] }, 'title="nook.toml"'))).toBe("nook.toml");
    expect(codeLabel(code({ className: ["language-sh"] }))).toBe("Shell");
    expect(codeLabel(code({ className: "language-go" }))).toBe("go");
    expect(codeLabel(code({}))).toBe("Code");
  });
});

describe("codeBlock", () => {
  it("wraps the block in a figure with a bar and a hidden copy button", () => {
    const c = code({ className: ["language-sh"] });
    interface Node {
      tagName: string;
      properties: Record<string, unknown>;
      children: Node[];
    }
    const figure = codeBlock({ type: "element", tagName: "pre", properties: {}, children: [c] }, c) as Node;
    expect(figure.tagName).toBe("figure");
    const [bar, pre] = figure.children;
    expect(bar?.tagName).toBe("figcaption");
    expect(pre?.tagName).toBe("pre");
    expect(pre?.properties["tabIndex"]).toBe(0);
    expect(JSON.stringify(bar)).toContain('"hidden":true');
  });
});

describe("fill", () => {
  it("fills every known placeholder and refuses unknown ones", () => {
    expect(fill("{{apps}} {{dashboard}}")).toBe(`${exampleAppsDomain} ${exampleDashboardDomain}`);
    expect(fill("{{install}}")).toContain("/install.sh");
    expect(() => fill("{{nope}}")).toThrow("unknown placeholder {{nope}}");
  });
});
