/** One searchable section of the docs (an entry of /search.json). */
export interface Entry {
  /** Where it is: a page, usually with the section's anchor. */
  url: string;
  /** The page's title. */
  page: string;
  /** The section's heading (or the page title for its introduction). */
  section: string;
  /** The section's text, without markup. */
  text: string;
}

/** A match, best first. */
export interface Result {
  entry: Entry;
  /** A piece of the text around the first match. */
  snippet: string;
}

const maxQuery = 100;

/** The words of a query, lower-cased; punctuation that names things (NOOK_X, sleep-after, nook.toml) is kept. */
export function terms(query: string): string[] {
  return query
    .slice(0, maxQuery)
    .toLowerCase()
    .split(/[^\p{L}\p{N}_.\-/]+/u)
    .map((t) => t.replace(/^[.\-/]+|[.\-/]+$/g, ""))
    .filter((t) => t.length > 0);
}

function count(haystack: string, needle: string, cap: number): number {
  let n = 0;
  for (
    let at = haystack.indexOf(needle);
    at !== -1 && n < cap;
    at = haystack.indexOf(needle, at + needle.length)
  )
    n++;
  return n;
}

/**
 * The sections containing every term, best first: a term in the heading
 * counts most (more at a word's start), then in the page title, then how
 * often it appears in the text.
 */
export function search(entries: readonly Entry[], query: string, limit = 8): Result[] {
  const words = terms(query);
  if (words.length === 0) return [];
  const scored: { entry: Entry; score: number }[] = [];
  for (const entry of entries) {
    const section = entry.section.toLowerCase();
    const page = entry.page.toLowerCase();
    const text = entry.text.toLowerCase();
    let score = 0;
    let all = true;
    for (const w of words) {
      const inSection = section.includes(w);
      const inPage = page.includes(w);
      const inText = count(text, w, 3);
      if (!inSection && !inPage && inText === 0) {
        all = false;
        break;
      }
      if (inSection) score += new RegExp(`(^|[^\\p{L}\\p{N}])${escape(w)}`, "u").test(section) ? 12 : 8;
      if (inPage) score += 4;
      score += inText;
    }
    if (all) scored.push({ entry, score });
  }
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limit).map(({ entry }) => ({ entry, snippet: snippet(entry.text, words) }));
}

function escape(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\/-]/g, "\\$&");
}

/** About 140 characters of text around the first term found, starting at a word. */
export function snippet(text: string, words: readonly string[], size = 140): string {
  if (text.length <= size) return text;
  const lower = text.toLowerCase();
  const hits = words.map((w) => lower.indexOf(w)).filter((i) => i >= 0);
  let start = Math.max(0, (hits.length > 0 ? Math.min(...hits) : 0) - 40);
  if (start > 0) start = text.lastIndexOf(" ", start) + 1;
  const piece = cut(text.slice(start), size);
  return `${start > 0 ? "…" : ""}${piece}${start + piece.length < text.length ? "…" : ""}`;
}

function cut(text: string, size: number): string {
  if (text.length <= size) return text;
  const space = text.lastIndexOf(" ", size);
  return text.slice(0, space > size / 2 ? space : size);
}

/** Splits text into pieces, marking those that match a term (for highlighting without HTML). */
export function highlight(text: string, words: readonly string[]): { text: string; match: boolean }[] {
  const real = words.filter((w) => w.length > 1);
  if (real.length === 0) return [{ text, match: false }];
  const re = new RegExp(`(${real.map(escape).join("|")})`, "giu");
  return text
    .split(re)
    .filter((p) => p.length > 0)
    .map((p) => ({ text: p, match: real.includes(p.toLowerCase()) }));
}
