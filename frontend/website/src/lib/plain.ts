import { fill } from "./placeholders.mjs";

/**
 * Markdown as plain text for the search index: markup removed (of HTML only
 * paragraphs, for notes; <app> and the like are text), link and
 * code text kept (commands and variable names are what people search for;
 * emphasis is only ever written with *, so NOOK_S3_BUCKET keeps its _),
 * placeholders filled.
 */
export function plain(markdown: string): string {
  return fill(markdown)
    .replace(/^```.*$/gm, "")
    .replace(/<\/?p(\s[^>]*)?>/g, "")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/gm, "")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/^\s*>\s?/gm, "")
    .replace(/^\s*([-*+]|\d+\.)\s+/gm, "")
    .replace(/\*{1,2}([^*\s][^*]*?)\*{1,2}/g, "$1")
    .replace(/`([^`]*)`/g, "$1")
    .replace(/\|/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * The page split at its second-level headings: the introduction, then one
 * part per heading, in order. Headings inside code blocks do not count.
 */
export function sections(markdown: string): { heading: string | undefined; body: string }[] {
  const parts: { heading: string | undefined; body: string }[] = [{ heading: undefined, body: "" }];
  let fenced = false;
  for (const line of markdown.split("\n")) {
    if (line.startsWith("```")) fenced = !fenced;
    const h2 = !fenced && /^## (.+)$/.exec(line);
    if (h2) parts.push({ heading: h2[1] ?? "", body: "" });
    else {
      const last = parts[parts.length - 1];
      if (last) last.body += `${line}\n`;
    }
  }
  return parts;
}
