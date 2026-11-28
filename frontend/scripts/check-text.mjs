// Fails when the dashboard's sources contain emojis: the UI, its copy and
// its code use words. `npm run lint` runs it.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
// Pictographs and dingbats, and the selectors and joiners that build emojis.
const emoji = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}]|\u{FE0F}|\u{200D}/u;

function files(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : [path];
  });
}

const sources = [
  ...files(join(root, "src")),
  ...files(join(root, "e2e")),
  ...files(join(root, "scripts")),
  join(root, "index.html"),
];
const offenders = sources.filter((file) => emoji.test(readFileSync(file, "utf8")));
if (offenders.length > 0) {
  console.error(`emojis found in:\n${offenders.map((f) => `  ${relative(root, f)}`).join("\n")}`);
  process.exit(1);
}
console.log(`no emojis in ${sources.length} files`);
