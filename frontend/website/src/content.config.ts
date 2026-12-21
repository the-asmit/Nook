import { defineCollection } from "astro:content";
import { glob } from "astro/loaders";
import { z } from "astro/zod";

/**
 * The docs pages: Markdown under src/content/docs, one page each. Where
 * they appear in the sidebar is set in src/content/nav.ts.
 */
const docs = defineCollection({
  loader: glob({ base: "./src/content/docs", pattern: "**/*.md" }),
  schema: z.object({
    /** The page title, also in the sidebar. */
    title: z.string().min(1).max(60),
    /** The title in search results: what someone would search for (the site's name is added). */
    seoTitle: z.string().min(18).max(53),
    /** One or two sentences: the lead under the title, search results and link previews. */
    description: z.string().min(100).max(160),
  }),
});

export const collections = { docs };
