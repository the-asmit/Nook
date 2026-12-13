import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

/** The repository root (frontend/dashboard/e2e is three levels down). */
export const repo = fileURLToPath(new URL("../../../", import.meta.url));

/**
 * The suite's own installation, started by e2e/stack.sh: its control plane
 * and its gateway. Never the development one on :3002 and :8090.
 */
export const baseURL = "http://localhost:8180";
export const gatewayPort = 8190;

/** The workspace and app the setup creates; "pw-" marks them as the suite's. */
export const workspace = "pw-team";
export const app = "pw-web";

/** An app's address on the suite's gateway. */
export const appHost = (path = "/") => `http://${app}--${workspace}.apps.localhost:${gatewayPort}${path}`;

/** Where the stack and signed-in browser states are kept (git-ignored, mode 0700). */
export const stateDir = `${repo}.nook-e2e/`;
export const stateOf = (user: "alice" | "bob") => `${stateDir}${user}.json`;

/** The password e2e/stack.sh generated for a user of the suite's own Dex. */
export function password(user: "alice" | "bob" | "mallory"): string {
  const key = `DEX_${user.toUpperCase()}_PASSWORD=`;
  const line = readFileSync(`${stateDir}env`, "utf8")
    .split("\n")
    .find((l) => l.startsWith(key));
  if (!line) throw new Error(`no ${key.slice(0, -1)} in .nook-e2e/env`);
  return line.slice(key.length).trim();
}

export const emails = {
  alice: "alice@nook.test",
  bob: "bob@partner.test",
  mallory: "mallory@outside.test",
} as const;

/** The suite's Mailpit (e2e/stack.sh), which receives every email it sends. */
export const mailpitURL = "http://127.0.0.1:8125";
