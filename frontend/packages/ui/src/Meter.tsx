/**
 * How much of a limit is used, as a thin bar under the figures. It turns
 * to the warning color from 90% and to the error color at the limit, so
 * the color still means status. The bar is an SVG because the CSP allows
 * no inline styles to set a width.
 */
export function Meter({ value, max, label }: { value: number; max: number; label: string }) {
  const ratio = max > 0 ? Math.min(value / max, 1) : value > 0 ? 1 : 0;
  const fill = ratio >= 1 ? "fill-bad" : ratio >= 0.9 ? "fill-warn" : "fill-secondary";
  return (
    <div
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={Math.min(value, max)}
      aria-valuetext={`${value} of ${max}`}
      className="mt-1.5 h-1 w-full max-w-32 overflow-hidden rounded-full bg-raised"
    >
      <svg aria-hidden="true" className="block h-full w-full" viewBox="0 0 100 1" preserveAspectRatio="none">
        <rect width={ratio * 100} height="1" className={fill} />
      </svg>
    </div>
  );
}
