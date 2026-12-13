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
  fractionalSecondDigits: 3,
  hour12: false,
});

/**
 * The viewer's time zone as people read it ("IST", "CET"), or its offset
 * ("GMT+5:30") where the locale has no short name: log times are shown in
 * it, while apps often print UTC in their messages.
 */
function zoneName(): string {
  const part = new Intl.DateTimeFormat(undefined, { timeZoneName: "short" })
    .formatToParts(new Date())
    .find((p) => p.type === "timeZoneName");
  return part?.value ?? "local time";
}

/** A log line's full timestamp in UTC, for its tooltip. */
export function utcStamp(time: string): string {
  const d = new Date(time);
  if (Number.isNaN(d.getTime())) return time;
  return `${d.toISOString().replace("T", " ").replace("Z", "")} UTC`;
}

/** Time, stream and message, or (on phones) time and message. */
const columns = "grid grid-cols-[6.5rem_minmax(0,1fr)] gap-x-3 sm:grid-cols-[6.5rem_3.5rem_minmax(0,1fr)]";

/**
 * A log in monospace, single-spaced, that keeps scrolling to the newest
 * line while the reader is at the bottom (scrolling up stops that until
 * they return). Runtime logs (showTime) show time, stream and message in
 * columns, stderr marked in the error color (only the stream: many
 * programs log everything there); build logs are plain lines.
 */
export function LogView({
  lines,
  label,
  empty,
  showTime = false,
  compact = false,
}: {
  lines: LogLine[];
  label: string;
  empty: string;
  showTime?: boolean;
  /** As tall as its lines (up to 18rem), inside a panel. */
  compact?: boolean;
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
      className={`overflow-auto overscroll-contain bg-log-bg font-mono text-[0.8125rem] leading-5 text-log-fg ${
        compact ? "max-h-72" : "h-[28rem] rounded-lg border border-line"
      }`}
    >
      {showTime ? (
        <div
          aria-hidden="true"
          className={`${columns} sticky top-0 border-b border-line bg-log-bg px-4 py-2 font-sans text-xs text-log-muted`}
        >
          <span>Time ({zoneName()})</span>
          <span className="hidden sm:block">Stream</span>
          <span>Message</span>
        </div>
      ) : null}
      <div className="py-2">
        {lines.length === 0 ? (
          <p className="px-4 text-log-muted">{empty}</p>
        ) : (
          lines.map((l) => {
            const err = l.stream === "stderr";
            // Off-screen lines skip layout and paint (a log keeps up to maxLines).
            // (A compact log holds a few lines: it renders them all.)
            const fast = compact ? "" : "[contain-intrinsic-size:auto_1.25rem] [content-visibility:auto]";
            return showTime ? (
              <div key={l.id} className={`${columns} px-4 ${fast}`}>
                <time
                  dateTime={l.time}
                  title={l.time ? utcStamp(l.time) : undefined}
                  className="text-log-muted select-none"
                >
                  {l.time ? timeFormat.format(new Date(l.time)) : ""}
                </time>
                <span
                  className={`hidden select-none sm:block ${err ? "font-medium text-log-err" : "text-log-muted"}`}
                >
                  {l.stream}
                </span>
                <span className="break-all whitespace-pre-wrap">{l.text}</span>
              </div>
            ) : (
              <div key={l.id} className={`px-4 break-all whitespace-pre-wrap ${fast}`}>
                {l.text}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
