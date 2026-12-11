import { useQuery } from "@tanstack/react-query";

import { client, type Schemas, unwrap } from "../api/client";

/** The installation's version and commit (they never change while it runs). */
export function useServerInfo() {
  return useQuery({
    queryKey: ["server"],
    queryFn: () => unwrap(client.GET("/api/v1/server")),
    staleTime: Infinity,
  });
}

/**
 * How the account menu names the build: "Version v1.2.0 (abc1234)" for a
 * release, "dev (abc1234)" for anything else.
 */
export function versionLabel(info: Schemas["ServerInfo"]): string {
  const commit = info.commit === "unknown" ? "unknown commit" : info.commit.slice(0, 7);
  return info.release ? `Version ${info.version} (${commit})` : `dev (${commit})`;
}
