// Fails when a domain is written anywhere on the website except
// site.config.mjs: every address must come from its values, so changing the
// domain is one edit. Local development addresses (localhost, 127.0.0.1)
// are allowed: the terminal shows real output from a development install.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

import { exampleAppsDomain, siteURL } from "../site.config.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const configured = [new URL(siteURL).hostname, exampleAppsDomain];
const local = (host) => host === "localhost" || host.endsWith(".localhost") || /^\d+(\.\d+){3}$/.test(host);

function* files(dir) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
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
    for (const m of text.matchAll(/https?:\/\/([a-z0-9.-]+)/gi)) {
      const host = (m[1] ?? "").toLowerCase();
      if (!local(host) && !host.endsWith("w3.org"))
        problems.push(`${name}: names ${host}; take addresses from site.config.mjs`);
    }
  }
}
if (problems.length > 0) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log("no hardcoded domains");
