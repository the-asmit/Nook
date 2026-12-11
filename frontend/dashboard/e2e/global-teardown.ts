import { execFileSync } from "node:child_process";
import { join } from "node:path";

import { repo } from "./env";

/** Runs e2e/stack.sh with the given arguments, showing its output. */
export function stack(...args: string[]) {
  execFileSync(join(repo, "frontend/dashboard/e2e/stack.sh"), args, {
    stdio: "inherit",
    timeout: 5 * 60_000,
  });
}

/**
 * Stops the suite's installation and removes the containers and networks its
 * agent made. NOOK_E2E_KEEP=1 leaves it running to look around afterwards
 * (http://localhost:8180); `frontend/dashboard/e2e/stack.sh down` stops it.
 */
export default function globalTeardown() {
  if (process.env["NOOK_E2E_KEEP"] === "1") return;
  stack("down");
}
