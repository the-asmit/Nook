import { useEffect, useRef, useState } from "react";

import { reducedMotion } from "./motion";

/**
 * A figure that counts up from zero when it first appears (300 ms,
 * ease-out), then shows changes at once. Screen readers get the real value
 * from the start; only the painted digits move. Reduced motion shows the
 * value directly.
 */
export function CountUp({ value, format = String }: { value: number; format?: (n: number) => string }) {
  const [shown, setShown] = useState<number | null>(null);
  const counted = useRef(false);
  useEffect(() => {
    if (counted.current) return;
    counted.current = true;
    if (reducedMotion() || value <= 0 || typeof requestAnimationFrame !== "function") return;
    const start = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / 300);
      setShown(t < 1 ? Math.round(value * (1 - (1 - t) ** 3)) : null);
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
    };
  }, [value]);
  if (shown === null) return <span className="tabular-nums">{format(value)}</span>;
  return (
    <span className="tabular-nums">
      <span aria-hidden="true">{format(shown)}</span>
      <span className="sr-only">{format(value)}</span>
    </span>
  );
}
