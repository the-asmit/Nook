import type { APIRoute } from "astro";

import script from "../../../../deploy/install/install.sh?raw";
import { fillScript } from "../lib/install-script";

/** The installer, with this site's address and repository filled in. */
export const GET: APIRoute = () =>
  new Response(fillScript(script), { headers: { "Content-Type": "text/x-shellscript; charset=utf-8" } });
