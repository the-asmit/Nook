/**
 * Where the home page points into the docs. The docs pages are built in
 * the next stage under these paths; keeping them in one place keeps the
 * two in step.
 */
export const docs = {
  home: "/docs/",
  installation: "/docs/installation/",
  quickstart: "/docs/quickstart/",
  deployments: "/docs/concepts/deployments/",
  sleep: "/docs/concepts/sleep-and-wake/",
  access: "/docs/concepts/access/",
  failover: "/docs/concepts/failover/",
  databases: "/docs/concepts/databases/",
  signIn: "/docs/sign-in/",
  security: "/docs/security/",
  troubleshooting: "/docs/troubleshooting/",
  faq: "/docs/faq/",
} as const;
