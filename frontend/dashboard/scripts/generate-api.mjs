// Generates src/api/schema.ts (TypeScript types for every path and schema)
// from api/openapi.yaml. `make frontend-api` runs it; CI fails when the
// committed file differs from a fresh run.
import { writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import openapiTS, { astToString } from "openapi-typescript";
import { format, resolveConfig } from "prettier";

const spec = new URL("../../../api/openapi.yaml", import.meta.url);
const target = fileURLToPath(new URL("../src/api/schema.ts", import.meta.url));

const ast = await openapiTS(spec);
const header = "// Generated from api/openapi.yaml by `make frontend-api`. Do not edit.\n\n";
const code = await format(header + astToString(ast), {
  ...(await resolveConfig(target)),
  parser: "typescript",
});
await writeFile(target, code);
console.log("generated src/api/schema.ts from api/openapi.yaml");
