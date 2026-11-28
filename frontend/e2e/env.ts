import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

/** Where the dev stack's dashboard is served. */
export const baseURL = process.env["NOOK_E2E_URL"] ?? "http://localhost:8080";

/** The workspace and app the tests create and use. */
export const workspace = "e2e-team";
export const app = "e2e-web";

/** Where signed-in browser states are kept (git-ignored, never committed). */
export const authDir = fileURLToPath(new URL("../.playwright/", import.meta.url));
export const stateOf = (user: "alice" | "bob") => `${authDir}${user}.json`;

/**
 * The Dex users' passwords: NOOK_E2E_<USER>_PASSWORD, or the values `make env`
 * generated into the repository's .env. They stay in this process.
 */
export function password(user: "alice" | "bob"): string {
  const fromEnv = process.env[`NOOK_E2E_${user.toUpperCase()}_PASSWORD`];
  if (fromEnv) return fromEnv;
  const dotenv = readFileSync(fileURLToPath(new URL("../../.env", import.meta.url)), "utf8");
  const key = `DEX_${user.toUpperCase()}_PASSWORD=`;
  const line = dotenv.split("\n").find((l) => l.startsWith(key));
  if (!line)
    throw new Error(
      `no ${key.slice(0, -1)} in .env; run make env, or set NOOK_E2E_${user.toUpperCase()}_PASSWORD`,
    );
  return line.slice(key.length).trim();
}

export const emails = { alice: "alice@nook.test", bob: "bob@partner.test" } as const;
