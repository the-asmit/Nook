// The website's single configuration. Every absolute address on the site
// (canonical links, the sitemap, Open Graph tags, the install command) is
// derived from siteURL, and example addresses from exampleAppsDomain and
// exampleDashboardDomain (the docs write them as {{apps}} and {{dashboard}}),
// and the license's page from licenseURL ({{license}});
// nothing else may name a domain (scripts/check-domains.mjs fails if
// something does).

/** Where the website (and the installer script) is served. */
export const siteURL = "https://nook.codes";

/**
 * The apps domain the examples use (an installation chooses its own; apps
 * live at <app>--<workspace>.<apps domain>).
 */
export const exampleAppsDomain = "apps.example.com";

/**
 * The dashboard address the docs use in examples (an installation's
 * NOOK_PUBLIC_URL host).
 */
export const exampleDashboardDomain = "nook.example.com";

/**
 * The license's own page (the terms Nook is licensed under: PolyForm
 * Shield 1.0.0; the repository's LICENSE holds the same text).
 */
export const licenseURL = "https://polyformproject.org/licenses/shield/1.0.0";

/** The author's pages, linked from the footer. */
export const author = {
  name: "Asmit Nayan",
  portfolio: "https://asmitnayan.me",
  github: "https://github.com/the-asmit",
  linkedin: "https://www.linkedin.com/in/asmit-nayan/",
};

/** The GitHub repository releases are published in; install.sh downloads from it. */
export const releasesRepository = "the-asmit/nook";

/** The repository's page, linked from the footer and the install page. */
export const repositoryURL = `https://github.com/${releasesRepository}`;

/** The newest release ({{releases}} in the docs): the only place to get the CLI for Windows. */
export const latestReleaseURL = `${repositoryURL}/releases/latest`;

/** The one-line install command shown on the site. */
export const installCommand = `curl -fsSL ${siteURL}/install.sh | sh`;
