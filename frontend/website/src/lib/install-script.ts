import { releasesRepository, siteURL } from "../../site.config.mjs";

const values: Record<string, string> = { SITE_URL: siteURL, REPOSITORY: releasesRepository };

/**
 * Fills the @NAME@ placeholders of deploy/install/install.sh. The values
 * end up inside single quotes in a script people run as root, so anything
 * but plain address characters fails the build, and so does a placeholder
 * nobody knows.
 */
export function fillScript(script: string): string {
  return script.replace(/@([A-Z_]+)@/g, (_, name: string) => {
    const value = values[name];
    if (value === undefined) throw new Error(`unknown placeholder @${name}@ in install.sh`);
    if (!/^[A-Za-z0-9:/._-]+$/.test(value)) throw new Error(`${name} cannot go into install.sh: ${value}`);
    return value;
  });
}
