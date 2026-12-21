import { docs } from "./links";

/** One sidebar entry; titles of Markdown pages come from their front matter. */
export interface NavLink {
  href: string;
  /** Only for pages that are not Markdown (the overview, the references). */
  title?: string;
  description?: string;
}

/** The docs sidebar, in reading order (previous and next follow it). */
export const nav: { title: string; links: NavLink[] }[] = [
  {
    title: "Get started",
    links: [
      { href: docs.home, title: "Overview", description: "What Nook is, and where to start reading." },
      { href: docs.installation },
      { href: docs.quickstart },
    ],
  },
  {
    title: "Concepts",
    links: [
      { href: docs.workspaces },
      { href: docs.apps },
      { href: docs.access },
      { href: docs.sleep },
      { href: docs.deployments },
      { href: docs.databases },
      { href: docs.failover },
    ],
  },
  {
    title: "Guides",
    links: [
      { href: docs.signIn },
      { href: docs.security },
      { href: docs.troubleshooting },
      { href: docs.faq },
      { href: docs.heroku },
    ],
  },
  {
    title: "Reference",
    links: [
      {
        href: docs.configuration,
        title: "Configuration",
        description:
          "Every environment variable of nook-server, nook-gateway and nook-agent, with its default.",
      },
      {
        href: docs.cli,
        title: "CLI",
        description: "Every command and flag of the nook CLI and of nook-agent.",
      },
    ],
  },
];
