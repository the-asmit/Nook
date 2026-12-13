/**
 * Nook's mark: a rounded tile with an arched niche (a nook, a sheltered
 * place) and the nook corner tucked into its top-left, the same corner
 * that marks what is current in the interface. Flat, in the text color;
 * the cut-outs take the color of the surface behind it.
 */
export function Mark({ size = 20, className = "" }: { size?: 20 | 24 | 28; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      aria-hidden="true"
      focusable="false"
      className={`shrink-0 ${className}`}
    >
      <rect width="24" height="24" rx="6.5" className="fill-fg" />
      <path d="M9.5 19.5v-6.25a3.75 3.75 0 0 1 7.5 0v6.25z" className="fill-canvas" />
      <path
        d="M4.75 9.25v-2.5a2 2 0 0 1 2-2h2.5"
        fill="none"
        strokeWidth="1.6"
        strokeLinecap="round"
        className="stroke-canvas"
      />
    </svg>
  );
}

/** The mark with the name set beside it, tracked tight. */
export function Wordmark({ className = "" }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2 ${className}`}>
      <Mark />
      <span className="text-base font-semibold tracking-heading text-fg">Nook</span>
    </span>
  );
}
