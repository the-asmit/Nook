// The docs name addresses only through placeholders, filled from
// site.config.mjs at build time, so changing a domain stays one edit (and
// scripts/check-domains.mjs can refuse any address written out).
import {
  exampleAppsDomain,
  exampleDashboardDomain,
  installCommand,
  latestReleaseURL,
  licenseURL,
  siteURL,
} from "../../site.config.mjs";

/** @type {Record<string, string>} */
const values = {
  site: siteURL,
  install: installCommand,
  dashboard: exampleDashboardDomain,
  apps: exampleAppsDomain,
  license: licenseURL,
  releases: latestReleaseURL,
};

const pattern = /\{\{([a-z]+)\}\}/g;

/**
 * Replaces every {{name}} in text with its configured value. An unknown
 * name is a mistake in the docs, so it fails the build.
 *
 * @param {string} text
 * @returns {string}
 */
export function fill(text) {
  return text.replace(pattern, (_, name) => {
    const value = values[name];
    if (value === undefined) throw new Error(`unknown placeholder {{${name}}}`);
    return value;
  });
}
