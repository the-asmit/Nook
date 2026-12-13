/**
 * Nook's progress language, drawn one way everywhere: rounded segments in
 * a row with small gaps, grown from the left. Finished parts are neutral
 * steps, the part in progress is the accent, a failure is red, and a
 * release that went live ends in the live line (signal cyan). The deploy
 * timeline, quota meters and the memory stack all use it. SVG, because the
 * CSP allows no inline styles to set a width.
 */

/** How a segment is painted. */
export type SegmentTone = "step-1" | "step-2" | "step-3" | "active" | "warn" | "bad" | "track";

export interface Segment {
  /** Its share of the bar (any unit; segments are scaled together). */
  value: number;
  tone: SegmentTone;
  /** A tooltip (the native one, for pointers). */
  title?: string;
}

const fills: Record<SegmentTone, string> = {
  "step-1": "fill-fg",
  "step-2": "fill-secondary",
  "step-3": "fill-line-strong",
  active: "fill-accent",
  warn: "fill-warn",
  bad: "fill-bad",
  track: "fill-raised",
};

const width = 1000;
const gap = 4;

/**
 * The bar itself: segments sized by value against total (their sum when
 * omitted; the rest is the track). Decorative unless labeled: the text
 * next to it says the same.
 */
export function SegmentBar({
  segments,
  total,
  live = false,
  height = 6,
  label,
  className = "",
}: {
  segments: Segment[];
  total?: number;
  /** Ends the bar in the live line. */
  live?: boolean;
  height?: 4 | 6 | 8;
  /** Read out instead of the segments (role img). */
  label?: string;
  className?: string;
}) {
  const sum = segments.reduce((s, x) => s + Math.max(x.value, 0), 0);
  const scale = Math.max(total ?? sum, sum, 1);
  const cap = live ? 36 : 0;
  const room = width - cap;
  // A segment is never thinner than its rounding, so a short phase still shows.
  const shown = segments.filter((s) => s.value > 0);
  const widths = shown.map((s) => Math.max((s.value / scale) * room - gap, height));
  const starts = widths.map((_, i) => widths.slice(0, i).reduce((sum, w) => sum + w + gap, 0));
  const rects = shown.map((s, i) => (
    <rect
      key={i}
      x={starts[i]}
      y={0}
      width={widths[i]}
      height={height}
      rx={height / 2}
      className={`nook-bar animate-grow ${fills[s.tone]} ${s.tone === "active" ? "animate-skeleton" : ""}`}
    >
      {s.title ? <title>{s.title}</title> : null}
    </rect>
  ));
  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      className={`block w-full overflow-visible ${{ 4: "h-1", 6: "h-1.5", 8: "h-2" }[height]} ${className}`}
    >
      {total !== undefined && total > sum ? (
        <rect x={0} y={0} width={width} height={height} rx={height / 2} className={fills.track} />
      ) : null}
      {rects}
      {live ? (
        <>
          <rect
            x={width - cap + gap}
            y={-height}
            width={cap - gap}
            height={height * 3}
            rx={height}
            className="nook-live-glow fill-accent"
          />
          <rect
            x={width - cap + gap}
            y={0}
            width={cap - gap}
            height={height}
            rx={height / 2}
            className="nook-bar nook-live-cap fill-accent"
          />
        </>
      ) : null}
    </svg>
  );
}

/** One step of a rollout, with how long it took (null: not reached). */
export interface Phase {
  label: string;
  seconds: number | null;
  state: "done" | "active" | "waiting" | "failed";
}

function secondsLabel(s: number): string {
  if (s < 60) return `${Math.max(Math.round(s), 0)} s`;
  const m = Math.floor(s / 60);
  return `${m} min ${Math.round(s - m * 60)} s`;
}

/**
 * A rollout as Nook's deploy timeline: queued, building, deploying, each a
 * segment as long as it took, and the live line once it is live. The
 * legend under it gives every phase in words.
 */
export function PhaseBar({ phases, live, label }: { phases: Phase[]; live: boolean; label: string }) {
  const doneTones: SegmentTone[] = ["step-3", "step-2", "step-1"];
  let done = 0;
  const segments: Segment[] = phases.map((p) => {
    if (p.state === "failed") return { value: Math.max(p.seconds ?? 1, 1), tone: "bad", title: p.label };
    if (p.state === "active") return { value: Math.max(p.seconds ?? 1, 1), tone: "active", title: p.label };
    if (p.state === "waiting") return { value: 0, tone: "track" };
    const tone = doneTones[Math.min(done++, doneTones.length - 1)] ?? "step-1";
    return { value: Math.max(p.seconds ?? 0, 1), tone, title: p.label };
  });
  const reached = phases.filter((p) => p.state !== "waiting");
  const total = reached.reduce((s, p) => s + (p.seconds ?? 0), 0);
  return (
    <div>
      <SegmentBar segments={segments} live={live} height={8} label={label} />
      <ul className="mt-2.5 flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted">
        {phases.map((p) => (
          <li key={p.label} className="inline-flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className={`h-1 w-2.5 rounded-full ${
                p.state === "active"
                  ? "bg-accent"
                  : p.state === "failed"
                    ? "bg-bad"
                    : p.state === "waiting"
                      ? "bg-raised"
                      : "bg-secondary"
              }`}
            />
            {p.label}
            <span className="font-medium text-fg tabular-nums">
              {p.state === "waiting"
                ? "not yet"
                : p.state === "active"
                  ? "now"
                  : p.seconds !== null
                    ? secondsLabel(p.seconds)
                    : "done"}
            </span>
          </li>
        ))}
        {reached.length > 1 && !phases.some((p) => p.state === "active") ? (
          <li>
            Total <span className="font-medium text-fg tabular-nums">{secondsLabel(total)}</span>
          </li>
        ) : null}
        {live ? (
          <li className="inline-flex items-center gap-1.5">
            <span aria-hidden="true" className="h-1 w-2.5 rounded-full bg-accent" />
            <span className="font-medium text-fg">Live</span>
          </li>
        ) : null}
      </ul>
    </div>
  );
}
