import { useEffect, useRef } from "react";

export interface LogLine {
  id: number;
  text: string;
  /** RFC 3339 time (runtime logs). */
  time?: string;
  /** "stdout" or "stderr" (runtime logs). */
  stream?: string;
}

/** The most lines a view keeps; older ones are dropped. */
export const maxLines = 5000;

/** Appends lines, keeping the newest maxLines. */
export function appendLines(lines: LogLine[], more: LogLine[]): LogLine[] {
  const all = lines.concat(more);
  return all.length > maxLines ? all.slice(all.length - maxLines) : all;
}

const timeFormat = new Intl.DateTimeFormat("en", {
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: false,
});

/**
 * A log in monospace that keeps scrolling to the newest line while the
 * reader is at the bottom (scrolling up stops that until they return).
 */
export function LogView({
  lines,
  label,
  empty,
  showTime = false,
}: {
  lines: LogLine[];
  label: string;
  empty: string;
  showTime?: boolean;
}) {
  const box = useRef<HTMLDivElement>(null);
  const pinned = useRef(true);
  useEffect(() => {
    const el = box.current;
    if (el && pinned.current) el.scrollTop = el.scrollHeight;
  }, [lines]);
  return (
    <div
      ref={box}
      role="log"
      aria-label={label}
      aria-live="off"
      tabIndex={0}
      onScroll={(e) => {
        const el = e.currentTarget;
        pinned.current = el.scrollHeight - el.scrollTop - el.clientHeight < 24;
      }}
      className="h-[28rem] overflow-auto overscroll-contain rounded-lg border border-line bg-log-bg px-4 py-3 font-mono text-[0.8125rem] leading-5 text-log-fg"
    >
      {lines.length === 0 ? (
        <p className="text-log-muted">{empty}</p>
      ) : (
        lines.map((l) => (
          // Off-screen lines skip layout and paint (a log keeps up to maxLines).
          <div
            key={l.id}
            className="flex gap-3 whitespace-pre-wrap break-all [contain-intrinsic-size:auto_1.25rem] [content-visibility:auto]"
          >
            {showTime && l.time ? (
              <time dateTime={l.time} className="shrink-0 text-log-muted select-none">
                {timeFormat.format(new Date(l.time))}
              </time>
            ) : null}
            <span className={l.stream === "stderr" ? "text-log-err" : undefined}>{l.text}</span>
          </div>
        ))
      )}
    </div>
  );
}
