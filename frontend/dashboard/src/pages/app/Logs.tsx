import {
  appendLines,
  Button,
  ErrorState,
  type LogLine,
  LogView,
  SelectField,
  StatusLamp,
  type Tone,
} from "@nook/ui";
import { useMemo, useRef, useState } from "react";

import { useEventStream } from "../../lib/useEventStream";
import { useAppContext } from "./AppLayout";

const sinceOptions = [
  { value: "", label: "Any time" },
  { value: "5m", label: "Last 5 minutes" },
  { value: "15m", label: "Last 15 minutes" },
  { value: "1h", label: "Last hour" },
  { value: "6h", label: "Last 6 hours" },
  { value: "24h", label: "Last 24 hours" },
];
const tailOptions = ["100", "500", "1000", "5000"];

let nextLine = 1;

/**
 * Orders two RFC 3339 times with nanosecond precision (Docker's), which
 * Date.parse would cut to milliseconds: the fraction is padded to nine
 * digits so the strings compare in time order.
 */
export function compareTimes(a: string, b: string): number {
  const norm = (t: string) =>
    t.replace(
      /(\.\d+)?Z$/,
      (_, fraction: string | undefined) => `.${(fraction ?? ".").slice(1).padEnd(9, "0")}Z`,
    );
  const x = norm(a);
  const y = norm(b);
  return x < y ? -1 : x > y ? 1 : 0;
}

/** Live runtime output of the app's instance, with since/tail, pause and clear. */
export function Logs() {
  const { ws, slug, app } = useAppContext();
  const [since, setSince] = useState("15m");
  const [tail, setTail] = useState("500");
  const [paused, setPaused] = useState(false);
  // Resuming continues from the pause instead of replaying the tail.
  const [resumeFrom, setResumeFrom] = useState<string | null>(null);
  const [pausedAt, setPausedAt] = useState("");
  const [lines, setLines] = useState<LogLine[]>([]);
  const [end, setEnd] = useState("");
  const [attempt, setAttempt] = useState(0);
  // The newest line received; after a resume, older or equal ones are
  // repeats (the server's "since" is coarser than the lines' times).
  const lastSeen = useRef("");

  const url = useMemo(() => {
    if (paused) return null;
    const q = new URLSearchParams({ follow: "1" });
    if (resumeFrom) {
      q.set("since", resumeFrom);
      q.set("tail", "0");
    } else {
      q.set("tail", tail);
      if (since) q.set("since", since);
    }
    return `/api/v1/workspaces/${encodeURIComponent(ws)}/apps/${encodeURIComponent(slug)}/logs?${q.toString()}`;
  }, [ws, slug, since, tail, paused, resumeFrom]);

  const stream = useEventStream(
    url,
    (event) => {
      if (event.event === "line") {
        const l = JSON.parse(event.data) as { time: string; stream: string; text: string };
        if (resumeFrom && lastSeen.current && compareTimes(l.time, lastSeen.current) <= 0) return;
        if (!lastSeen.current || compareTimes(l.time, lastSeen.current) > 0) lastSeen.current = l.time;
        setLines((all) => appendLines(all, [{ id: nextLine++, ...l }]));
      } else if (event.event === "end") {
        const { reason } = JSON.parse(event.data) as { reason?: string };
        setEnd(reason ?? "");
      }
    },
    attempt,
  );

  const restart = (apply: () => void) => {
    apply();
    setAttempt((a) => a + 1);
    setResumeFrom(null);
    setLines([]);
    setEnd("");
    lastSeen.current = "";
  };

  const status: { text: string; tone: Tone } = paused
    ? { text: "Paused", tone: "off" }
    : stream.state === "connecting"
      ? { text: "Connecting", tone: "none" }
      : stream.state === "open"
        ? { text: "Live", tone: "ok" }
        : stream.state === "ended"
          ? { text: `Stream ended${end ? `: ${end}` : ""}`, tone: "off" }
          : stream.state === "error"
            ? { text: "Disconnected", tone: "bad" }
            : { text: "", tone: "none" };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="w-44">
          <SelectField
            label="Since"
            value={since}
            onChange={(e) => {
              const value = e.target.value;
              restart(() => {
                setSince(value);
              });
            }}
          >
            {sinceOptions.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </SelectField>
        </div>
        <div className="w-32">
          <SelectField
            label="Lines"
            value={tail}
            onChange={(e) => {
              const value = e.target.value;
              restart(() => {
                setTail(value);
              });
            }}
          >
            {tailOptions.map((t) => (
              <option key={t} value={t}>
                Last {t}
              </option>
            ))}
          </SelectField>
        </div>
        <div className="flex gap-2">
          <Button
            onClick={() => {
              if (paused) {
                // Lines written while paused arrive on resume.
                setResumeFrom(pausedAt);
                setEnd("");
              } else {
                setPausedAt(new Date().toISOString());
              }
              setPaused(!paused);
            }}
            aria-pressed={paused}
          >
            {paused ? "Resume" : "Pause"}
          </Button>
          <Button
            onClick={() => {
              setLines([]);
            }}
          >
            Clear
          </Button>
          {stream.state === "ended" || stream.state === "error" ? (
            <Button
              onClick={() => {
                restart(() => {
                  setPaused(false);
                });
              }}
            >
              Reconnect
            </Button>
          ) : null}
        </div>
        <p role="status" className="ml-auto flex h-9 items-center gap-2 text-sm text-secondary">
          {status.text ? <StatusLamp tone={status.tone} /> : null}
          {status.text}
        </p>
      </div>
      {stream.state === "error" ? <ErrorState error={stream.error} /> : null}
      <LogView
        lines={lines}
        showTime
        label={`Runtime logs of ${app.slug}`}
        empty={
          app.instance
            ? "No output in this period. Pick a longer period, or visit the app to make it log something."
            : "The app has no instance yet. Deploy it first."
        }
      />
    </div>
  );
}
