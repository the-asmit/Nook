/**
 * Line drawings for empty states, in the icons' stroke (1.5 at 24 units,
 * drawn at 48 so they read as small illustrations of the same family).
 * Each is built from the nook motif: an open corner sheltering the thing
 * that is missing. Decorative: the empty state says it in words.
 */
export type ArtName = "apps" | "deployments" | "databases" | "people" | "keys" | "logs" | "nodes" | "search";

const corner = "M6 18V9.5A3.5 3.5 0 0 1 9.5 6H18";

const drawings: Record<ArtName, string> = {
  // A window waiting in the corner.
  apps: "M16 20h20a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H16a2 2 0 0 1-2-2V22a2 2 0 0 1 2-2zM14 26h24M18 23h.01M21 23h.01",
  // A timeline of three segments, the last one open.
  deployments: "M14 30h6M24 30h6M34 30h4M14 36h24M14 24h10",
  // A cylinder.
  databases:
    "M18 20c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3zM18 20v14c0 1.7 3.6 3 8 3s8-1.3 8-3V20M18 27c0 1.7 3.6 3 8 3s8-1.3 8-3",
  // Two people.
  people:
    "M22 25a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM14 36v-2a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v2M31 18a4 4 0 0 1 0 7.5M33 28.5a6 6 0 0 1 4 5.5v2",
  // A key.
  keys: "M22 30l10-10M29 23l3 3M32 20l3 3M19 37a5 5 0 1 0 0-10 5 5 0 0 0 0 10z",
  // Lines of output.
  logs: "M16 20h4M24 20h12M16 26h4M24 26h8M16 32h4M24 32h14M16 38h4",
  // Two stacked servers.
  nodes:
    "M16 18h20a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2H16a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2zM16 30h20a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2H16a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2zM19 22h.01M19 34h.01",
  // A magnifier over nothing.
  search: "M24 33a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM30 31l6 6",
};

/** An empty state's drawing: the nook corner and what belongs in it. */
export function EmptyArt({ name, className = "" }: { name: ArtName; className?: string }) {
  return (
    <svg
      viewBox="0 0 48 48"
      width="48"
      height="48"
      fill="none"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      className={`shrink-0 ${className}`}
    >
      <path d={corner} className="stroke-accent" />
      <path d={drawings[name]} className="stroke-muted" />
    </svg>
  );
}
