import { describe, expect, it } from "vitest";

import { exampleDashboardDomain } from "../../site.config.mjs";
import { plain, sections } from "./plain";

describe("plain", () => {
  it("removes markup and keeps link, code and variable text", () => {
    expect(plain("Set **`NOOK_S3_BUCKET`** in [the reference](/docs/x/) and *mind* it.")).toBe(
      "Set NOOK_S3_BUCKET in the reference and mind it.",
    );
  });
  it("flattens lists, tables, quotes and code fences", () => {
    const md = "- one\n1. two\n> three\n\n| a | b |\n| --- | :-: |\n| c | d |\n\n```sh\nnook deploy\n```";
    expect(plain(md)).toBe("one two three a b c d nook deploy");
  });
  it("removes a note's paragraph tags and keeps names in angle brackets", () => {
    expect(plain('<p class="text-sm">\n  A note.\n</p>\n`<app>--<port>`')).toBe("A note. <app>--<port>");
  });
  it("fills placeholders", () => {
    expect(plain("at {{dashboard}}")).toBe(`at ${exampleDashboardDomain}`);
  });
});

describe("sections", () => {
  it("splits at second-level headings outside code", () => {
    const parts = sections("intro\n## One\na\n```sh\n## not a heading\n```\n### Sub\nb\n## Two\nc");
    expect(parts.map((p) => p.heading)).toEqual([undefined, "One", "Two"]);
    expect(parts[1]?.body).toContain("## not a heading");
  });
});
