import { SegmentBar } from "./Bar";

/**
 * How much of a limit is used, as a thin bar under the figures, in Nook's
 * progress language (SegmentBar). It turns to the warning color from 90%
 * and to the error color at the limit, so the color still means status.
 */
export function Meter({ value, max, label }: { value: number; max: number; label: string }) {
  const ratio = max > 0 ? Math.min(value / max, 1) : value > 0 ? 1 : 0;
  const tone = ratio >= 1 ? "bad" : ratio >= 0.9 ? "warn" : "step-1";
  return (
    <div
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={Math.min(value, max)}
      aria-valuetext={`${value} of ${max}`}
      className="mt-2 w-full max-w-40"
    >
      <SegmentBar segments={[{ value: ratio, tone }]} total={1} height={4} />
    </div>
  );
}
