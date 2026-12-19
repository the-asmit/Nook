import { getCollection } from "astro:content";

import { nav } from "../content/nav";

/** A sidebar entry with its title resolved. */
export interface Page {
  href: string;
  title: string;
  description: string;
  section: string;
}

/** The address of a docs entry (src/content/docs/concepts/access.md → /docs/concepts/access/). */
export function hrefOf(id: string): string {
  return `/docs/${id}/`;
}

/**
 * The sidebar with every title resolved, checked both ways: a Markdown page
 * missing from the sidebar, or an entry without a page, fails the build.
 */
export async function pages(): Promise<{ sections: { title: string; pages: Page[] }[]; flat: Page[] }> {
  const entries = await getCollection("docs");
  const byHref = new Map(entries.map((e) => [hrefOf(e.id), e]));
  const listed = new Set<string>();
  const sections = nav.map((section) => ({
    title: section.title,
    pages: section.links.map((link): Page => {
      listed.add(link.href);
      const entry = byHref.get(link.href);
      if (entry) {
        return {
          href: link.href,
          title: entry.data.title,
          description: entry.data.description,
          section: section.title,
        };
      }
      if (!link.title || !link.description) throw new Error(`docs sidebar: no page for ${link.href}`);
      return { href: link.href, title: link.title, description: link.description, section: section.title };
    }),
  }));
  const missing = [...byHref.keys()].filter((href) => !listed.has(href));
  if (missing.length > 0)
    throw new Error(`docs pages missing from src/content/nav.ts: ${missing.join(", ")}`);
  return { sections, flat: sections.flatMap((s) => s.pages) };
}
