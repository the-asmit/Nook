/**
 * Nook's mark: a square with an arched niche cut into it, a nook. Flat, in
 * the text color; the niche takes the color of the surface behind it.
 */
export function Mark({ className = "" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 20 20"
      width="20"
      height="20"
      aria-hidden="true"
      focusable="false"
      className={className}
    >
      <rect width="20" height="20" rx="5" className="fill-fg" />
      <path d="M6.5 16V9.75a3.5 3.5 0 0 1 7 0V16z" className="fill-sidebar" />
    </svg>
  );
}
