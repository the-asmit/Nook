// Fails when a domain is written anywhere on the website except
// site.config.mjs: every address must come from its values, so changing the
// domain is one edit. Local development addresses (localhost, 127.0.0.1)
// are allowed: the terminal shows real output from a development install.
// w3.org and schema.org name vocabularies (XML namespaces, structured data).
// src/generated is not checked: it is the configuration and CLI reference
// written from the Go code by tools/docgen (make website-ref-check), so its
// addresses are the software's own defaults and examples, not the site's.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

import { author, exampleAppsDomain, exampleDashboardDomain, licenseURL, siteURL } from "../site.config.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const configured = [
  new URL(siteURL).hostname,
  exampleAppsDomain,
  exampleDashboardDomain,
  new URL(licenseURL).hostname,
  ...[author.portfolio, author.github, author.linkedin].map((u) => new URL(u).hostname),
];
const local = (host) => host === "localhost" || host.endsWith(".localhost") || /^\d+(\.\d+){3}$/.test(host);
// The docs' examples of a reader's own hosts use names reserved for that
// (RFC 2606 .example and .invalid, and .internal), which can never be a
// real site.
const reserved = (host) => /\.(example|invalid|internal)$/.test(host);

const vocabulary = (host) => host.endsWith("w3.org") || host === "schema.org";

const generated = join(root, "src", "generated");

function* files(dir) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (path === generated) continue;
    if (statSync(path).isDirectory()) yield* files(path);
    else if (/\.(astro|ts|tsx|mjs|js|css|md|mdx|html|svg|json|txt)$/.test(name)) yield path;
  }
}

const problems = [];
for (const dir of ["src", "public"]) {
  for (const path of files(join(root, dir))) {
    const text = readFileSync(path, "utf8");
    const name = relative(root, path);
    for (const host of configured) {
      if (text.includes(host)) problems.push(`${name}: names ${host}; import it from site.config.mjs`);
    }
    // A host that goes on with a {{placeholder}} (https://auth.{{apps}}) is
    // filled from site.config.mjs at build time.
    for (const m of text.matchAll(/https?:\/\/([a-z0-9.-]+)/gi)) {
      const host = (m[1] ?? "").toLowerCase();
      if (text.startsWith("{{", (m.index ?? 0) + m[0].length)) continue;
      if (!local(host) && !reserved(host) && !vocabulary(host))
        problems.push(`${name}: names ${host}; take addresses from site.config.mjs`);
    }
  }
}
if (problems.length > 0) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log("no hardcoded domains");
