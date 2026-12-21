import { author, licenseURL, siteURL } from "../../site.config.mjs";

/** The product's name, as titles, link previews and structured data use it. */
export const siteName = "Nook";

/** The home page's description, shared with its structured data. */
export const siteDescription =
  "Nook is a self-hosted private cloud for internal tools: deploy any app with a Dockerfile to servers you own, behind your team's sign-in, asleep when idle.";

/**
 * The text of <title>: the page's own title, then the site's name. A title
 * that starts with the name (the home page's) stays as it is.
 */
export function documentTitle(title: string): string {
  return title.startsWith(siteName) ? title : `${title} · ${siteName}`;
}

/** One step of a page's trail; the paths are this site's own. */
export interface Crumb {
  name: string;
  path: string;
}

type Data = Record<string, unknown>;

const context = "https://schema.org";
const absolute = (path: string) => new URL(path, siteURL).href;

/**
 * What the home page is about: the site, the program and its author, linked
 * by @id. It states only what the site says too: there are no ratings,
 * because there are no reviews to quote.
 */
export function softwareData(): Data {
  const person = { "@id": absolute("/#author") };
  const software = { "@id": absolute("/#software") };
  return {
    "@context": context,
    "@graph": [
      {
        "@type": "WebSite",
        "@id": absolute("/#website"),
        name: siteName,
        url: absolute("/"),
        description: siteDescription,
        inLanguage: "en",
        about: software,
        publisher: person,
      },
      {
        "@type": "SoftwareApplication",
        ...software,
        name: siteName,
        url: absolute("/"),
        description: siteDescription,
        image: absolute("/og.png"),
        applicationCategory: "DeveloperApplication",
        operatingSystem: "Linux",
        softwareRequirements: "A Linux server (amd64 or arm64) with Docker",
        downloadUrl: absolute("/install/"),
        softwareHelp: { "@type": "CreativeWork", url: absolute("/docs/") },
        license: licenseURL,
        isAccessibleForFree: true,
        offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
        author: person,
      },
      {
        "@type": "Person",
        ...person,
        name: author.name,
        url: author.portfolio,
        sameAs: [author.linkedin, author.github, author.portfolio],
      },
    ],
  };
}

/** The way to a page from the home page, for search results. */
export function breadcrumbData(trail: Crumb[]): Data {
  return {
    "@context": context,
    "@type": "BreadcrumbList",
    itemListElement: [{ name: siteName, path: "/" }, ...trail].map((crumb, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: crumb.name,
      item: absolute(crumb.path),
    })),
  };
}

/** JSON for a <script> element: no value can end the element early. */
export function serialize(data: Data): string {
  return JSON.stringify(data).replaceAll("<", "\\u003c");
}
