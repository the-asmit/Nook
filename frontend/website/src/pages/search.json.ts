import type { APIRoute } from "astro";
import { getCollection, render } from "astro:content";

import cli from "../generated/cli.json";
import config from "../generated/config.json";
import { docs } from "../content/links";
import { hrefOf } from "../lib/docs";
import { plain, sections } from "../lib/plain";
import { commandId, variableId } from "../lib/reference";
import type { Entry } from "../scripts/search";

/**
 * The docs search index: every section of every page and every entry of
 * the two references, as plain text. Built once with the site; the search
 * dialog fetches it the first time it opens.
 */
export const GET: APIRoute = async () => {
  const entries: Entry[] = [];
  for (const entry of await getCollection("docs")) {
    const url = hrefOf(entry.id);
    const page = entry.data.title;
    const { headings } = await render(entry);
    const slugs = headings.filter((h) => h.depth === 2);
    const parts = sections(entry.body ?? "");
    if (parts.length - 1 !== slugs.length)
      throw new Error(`search index: headings of ${entry.id} do not line up`);
    for (const [i, part] of parts.entries()) {
      const text = plain(part.body);
      if (i === 0)
        entries.push({ url, page, section: page, text: `${entry.data.description} ${text}`.trim() });
      else
        entries.push({
          url: `${url}#${slugs[i - 1]?.slug ?? ""}`,
          page,
          section: slugs[i - 1]?.text ?? "",
          text,
        });
    }
  }
  for (const binary of config.binaries) {
    for (const group of binary.groups) {
      for (const v of group.variables) {
        entries.push({
          url: `${docs.configuration}#${variableId(binary.name, v.name)}`,
          page: `Configuration: ${binary.name}`,
          section: v.name,
          text: `${group.name}. ${v.description}`,
        });
      }
    }
  }
  for (const program of cli.programs) {
    for (const c of program.commands) {
      entries.push({
        url: `${docs.cli}#${commandId(c.path)}`,
        page: "CLI",
        section: c.path,
        text: [c.summary, c.usage, ...(c.flags ?? []).map((f) => `--${f.name} ${f.usage}`)].join(" "),
      });
    }
  }
  return new Response(JSON.stringify(entries), { headers: { "Content-Type": "application/json" } });
};
