// Runs after `astro build`: every link between the site's pages, and every
// #anchor, must lead somewhere in dist/. The docs are pages of this site, so
// a link out to a source repository (instead of a page here) fails too,
// with three exceptions listed below.
// It also catches words glued to a link or code span ("theinstallation"),
// which happens when a line break in an .astro page sits next to a tag.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

import { author, latestReleaseURL, repositoryURL } from "../site.config.mjs";

const dist = fileURLToPath(new URL("../dist", import.meta.url));
const repositories = /^https?:\/\/(www\.)?(github\.com|gitlab\.com|bitbucket\.org)\//i;
// Exact addresses only, so a link to a file or a README still fails:
// - the author's profile in the footer: a person's page, not the docs;
// - Nook's own repository: people who are about to run it on their servers
//   want to read the source and report problems, which this site cannot hold;
// - its latest release: the archives are published only there, and Windows
//   has no installer that would fetch them.
const allowed = new Set([author.github, repositoryURL, latestReleaseURL]);

function* pages(dir) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) yield* pages(path);
    else if (name.endsWith(".html")) yield path;
  }
}

const ids = new Map();
const idsOf = (file) => {
  let set = ids.get(file);
  if (!set) {
    set = new Set([...readFileSync(file, "utf8").matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));
    ids.set(file, set);
  }
  return set;
};
const target = (path) => {
  const clean = decodeURIComponent(path);
  if (clean.endsWith("/")) return join(dist, clean, "index.html");
  return join(dist, clean);
};

const glued = /[a-z,;:]<(a|code|strong)[ >]|<\/(a|code|strong)>[a-z(]/g;

const problems = [];
for (const file of pages(dist)) {
  const page = "/" + relative(dist, file).replace(/index\.html$/, "");
  const html = readFileSync(file, "utf8");
  for (const m of html.replace(/<(pre|script|style)[\s\S]*?<\/\1>/g, "").matchAll(glued)) {
    problems.push(`${page}: a word is glued to a tag: ${m[0]}`);
  }
  for (const [, href] of readFileSync(file, "utf8").matchAll(/\shref="([^"]*)"/g)) {
    if (repositories.test(href) && !allowed.has(href)) {
      problems.push(`${page}: links to a repository (${href}); the docs belong on this site`);
      continue;
    }
    if (/^[a-z]+:/i.test(href) || href.startsWith("//")) continue;
    const [path = "", hash] = href.split("#");
    const dest = path === "" ? file : target(path.startsWith("/") ? path : page + path);
    if (!existsSync(dest)) {
      problems.push(`${page}: ${href} leads nowhere`);
      continue;
    }
    if (hash && dest.endsWith(".html") && !idsOf(dest).has(decodeURIComponent(hash))) {
      problems.push(`${page}: ${href} names a missing anchor`);
    }
  }
}
if (problems.length > 0) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log("every link leads somewhere");
