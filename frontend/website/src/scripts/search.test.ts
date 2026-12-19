import { describe, expect, it } from "vitest";

import { highlight, search, snippet, terms, type Entry } from "./search";

const entries: Entry[] = [
  {
    url: "/a/",
    page: "Access modes",
    section: "Grants",
    text: "A grant lets one email address open the app.",
  },
  {
    url: "/b/",
    page: "Configuration: nook-server",
    section: "NOOK_S3_BUCKET",
    text: "Object storage. Holds sources.",
  },
  {
    url: "/c/",
    page: "Troubleshooting",
    section: "The image runs as root",
    text: "Add a non-root USER to the image.",
  },
  {
    url: "/d/",
    page: "FAQ",
    section: "Which databases are supported?",
    text: "PostgreSQL, one bucket of backups.",
  },
];

describe("terms", () => {
  it("keeps names people search for whole", () => {
    expect(terms("NOOK_S3_BUCKET nook.toml sleep-after")).toEqual([
      "nook_s3_bucket",
      "nook.toml",
      "sleep-after",
    ]);
  });
  it("drops punctuation around words and bounds the query", () => {
    expect(terms("  (root)?  ")).toEqual(["root"]);
    expect(terms("x".repeat(500))[0]).toHaveLength(100);
  });
});

describe("search", () => {
  it("needs every term and ranks headings first", () => {
    const hits = search(entries, "s3 bucket").map((r) => r.entry.url);
    expect(hits).toEqual(["/b/"]);
    expect(search(entries, "bucket").map((r) => r.entry.url)).toEqual(["/b/", "/d/"]);
  });
  it("finds nothing for an empty query or a missing term", () => {
    expect(search(entries, "   ")).toEqual([]);
    expect(search(entries, "root kubernetes")).toEqual([]);
  });
  it("prefers a match at the start of a word in the heading", () => {
    expect(search(entries, "root")[0]?.entry.url).toBe("/c/");
  });
});

describe("snippet", () => {
  it("returns short text whole and cuts long text around the match", () => {
    expect(snippet("short", ["x"])).toBe("short");
    const long = `${"word ".repeat(60)}needle ${"tail ".repeat(60)}`;
    const s = snippet(long, ["needle"]);
    expect(s).toContain("needle");
    expect(s.startsWith("…")).toBe(true);
    expect(s.endsWith("…")).toBe(true);
    expect(s.length).toBeLessThanOrEqual(142);
  });
});

describe("highlight", () => {
  it("marks the terms, case-insensitively, without HTML", () => {
    expect(highlight("Grant a <b>grant</b>", ["grant"])).toEqual([
      { text: "Grant", match: true },
      { text: " a <b>", match: false },
      { text: "grant", match: true },
      { text: "</b>", match: false },
    ]);
  });
  it("ignores one-letter terms", () => {
    expect(highlight("a b", ["a"])).toEqual([{ text: "a b", match: false }]);
  });
});
