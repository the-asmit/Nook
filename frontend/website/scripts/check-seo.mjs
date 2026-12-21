// Runs after `astro build`: what search engines and link previews read must
// be right on every page of dist/. Titles and descriptions are present,
// unique and short enough to be shown whole; each page has one <h1>, its
// own canonical address, complete preview tags and valid structured data;
// the sitemap lists exactly the pages that may be indexed.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

import { siteURL } from "../site.config.mjs";

const dist = fileURLToPath(new URL("../dist", import.meta.url));

function* pages(dir) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) yield* pages(path);
    else if (name.endsWith(".html")) yield path;
  }
}

const entities = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#34;": '"', "&#39;": "'" };
const text = (value) => value?.replace(/&(amp|lt|gt|quot|#34|#39);/g, (m) => entities[m]);
const meta = (html, name) =>
  text(html.match(new RegExp(`<meta (?:name|property)="${name}" content="([^"]*)"`))?.[1]);

const problems = [];
const seen = new Map();
const indexed = new Set();

for (const file of pages(dist)) {
  const path = "/" + relative(dist, file).replace(/index\.html$/, "");
  const html = readFileSync(file, "utf8");
  const problem = (what) => problems.push(`${path}: ${what}`);
  const unique = (kind, value) => {
    const other = seen.get(kind + value);
    if (other) problem(`has the same ${kind} as ${other}`);
    seen.set(kind + value, path);
  };

  const title = text(html.match(/<title>([^<]*)<\/title>/)?.[1]) ?? "";
  const description = meta(html, "description") ?? "";
  unique("title", title);
  unique("description", description);
  const headings = [...html.matchAll(/<h1[\s>]/g)].length;
  if (headings !== 1) problem(`has ${headings} <h1> elements instead of one`);
  for (const [tag] of html.matchAll(/<img\s[^>]*>/g)) {
    if (!/\salt(=|\s|>)/.test(tag)) problem(`an image has no alt text: ${tag}`);
  }

  const canonical = html.match(/<link rel="canonical" href="([^"]*)"/)?.[1];
  if (path === "/404.html") {
    if (!meta(html, "robots")?.includes("noindex")) problem("may be indexed");
    if (canonical) problem("names a canonical address");
    continue;
  }
  indexed.add(siteURL + path);
  if (title.length < 25 || title.length > 60) problem(`title is ${title.length} characters, not 25 to 60`);
  if (description.length < 100 || description.length > 160)
    problem(`description is ${description.length} characters, not 100 to 160`);
  if (canonical !== siteURL + path) problem(`canonical is ${canonical}`);
  if (meta(html, "robots")) problem("has a robots tag");

  for (const [name, want] of [
    ["og:title", title],
    ["og:description", description],
    ["og:url", canonical],
    ["twitter:title", title],
    ["twitter:description", description],
    ["twitter:card", "summary_large_image"],
  ]) {
    if (meta(html, name) !== want) problem(`${name} is ${meta(html, name)}, not ${want}`);
  }
  for (const name of [
    "og:type",
    "og:site_name",
    "og:image",
    "og:image:alt",
    "twitter:image",
    "twitter:image:alt",
  ]) {
    if (!meta(html, name)) problem(`${name} is missing`);
  }
  const image = meta(html, "og:image") ?? "";
  if (!image.startsWith(siteURL) || !existsSync(join(dist, image.slice(siteURL.length))))
    problem(`og:image ${image} is not a file of this site`);

  const types = [];
  for (const [, json] of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
    try {
      const data = JSON.parse(json);
      types.push(...(data["@graph"] ?? [data]).map((node) => node["@type"]));
      if (data["@type"] === "BreadcrumbList" && data.itemListElement.at(-1).item !== canonical)
        problem("the breadcrumb trail does not end at the page itself");
    } catch (error) {
      problem(`structured data is not JSON: ${error.message}`);
    }
  }
  const want = path === "/" ? "SoftwareApplication" : "BreadcrumbList";
  if (!types.includes(want)) problem(`has no ${want} structured data`);
}

if (!existsSync(join(dist, "404.html")))
  problems.push("there is no 404.html: unknown addresses would answer 200");
const sitemap = `${siteURL}/sitemap-index.xml`;
if (!readFileSync(join(dist, "robots.txt"), "utf8").includes(`Sitemap: ${sitemap}`))
  problems.push("robots.txt does not name the sitemap");
const listed = new Set();
const locations = (name) =>
  [...readFileSync(join(dist, name), "utf8").matchAll(/<loc>([^<]*)<\/loc>/g)].map((m) => m[1]);
for (const part of locations("sitemap-index.xml")) {
  for (const url of locations(new URL(part).pathname)) listed.add(url);
}
for (const url of indexed) if (!listed.has(url)) problems.push(`the sitemap leaves out ${url}`);
for (const url of listed)
  if (!indexed.has(url)) problems.push(`the sitemap lists ${url}, which is not a page`);

if (problems.length > 0) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log(`${indexed.size} pages are ready for search engines`);
