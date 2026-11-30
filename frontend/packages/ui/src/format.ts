const relative = new Intl.RelativeTimeFormat("en", { numeric: "auto", style: "short" });
const absolute = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" });

const units: [Intl.RelativeTimeFormatUnit, number][] = [
  ["year", 365 * 24 * 3600],
  ["month", 30 * 24 * 3600],
  ["week", 7 * 24 * 3600],
  ["day", 24 * 3600],
  ["hour", 3600],
  ["minute", 60],
];

/** "5 min. ago", "in 2 days", or "just now". */
export function relativeTime(iso: string | null | undefined, now: number = Date.now()): string {
  if (!iso) return "never";
  const seconds = Math.round((Date.parse(iso) - now) / 1000);
  if (Math.abs(seconds) < 45) return "just now";
  for (const [unit, size] of units) {
    if (Math.abs(seconds) >= size) return relative.format(Math.round(seconds / size), unit);
  }
  return relative.format(Math.round(seconds / 60), "minute");
}

const spelled = new Intl.RelativeTimeFormat("en", { numeric: "always", style: "long" });

/** How long until a future time, for sentences: "in 30 days", "in 5 hours". */
export function timeUntil(iso: string, now: number = Date.now()): string {
  const seconds = Math.max((Date.parse(iso) - now) / 1000, 0);
  const day = 24 * 3600;
  if (seconds >= 365 * day) return spelled.format(Math.round(seconds / (365 * day)), "year");
  if (seconds >= 60 * day) return spelled.format(Math.round(seconds / (30 * day)), "month");
  if (seconds >= day) return spelled.format(Math.round(seconds / day), "day");
  if (seconds >= 3600) return spelled.format(Math.round(seconds / 3600), "hour");
  return spelled.format(Math.max(Math.round(seconds / 60), 1), "minute");
}

/** A full local date and time, for tooltips and detail fields. */
export function absoluteTime(iso: string | null | undefined): string {
  return iso ? absolute.format(new Date(iso)) : "";
}

/** "1m 12s", "3h 5m", "450ms". */
export function duration(fromIso: string | null | undefined, toIso: string | null | undefined): string {
  if (!fromIso || !toIso) return "";
  const ms = Date.parse(toIso) - Date.parse(fromIso);
  if (ms < 0) return "";
  if (ms < 1000) return `${ms}ms`;
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ${s % 60}s`;
  return `${Math.floor(m / 60)}h ${m % 60}m`;
}

/** "512 MB", "1.5 GB". */
export function bytes(n: number | null | undefined): string {
  if (n === null || n === undefined) return "";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let value = n;
  let i = 0;
  while (value >= 1024 && i < units.length - 1) {
    value /= 1024;
    i++;
  }
  return `${value >= 10 || i === 0 ? Math.round(value) : value.toFixed(1)} ${units[i] ?? "B"}`;
}

/** "0.5 CPU", "2 CPU" from millicores. */
export function cpu(millicores: number): string {
  return `${Number((millicores / 1000).toFixed(2))} CPU`;
}

/** The short form of a digest or ID for tables. */
export function short(id: string, length = 12): string {
  const value = id.startsWith("sha256:") ? id.slice(7) : id;
  return value.slice(0, length);
}

const durationUnits: [string, number][] = [
  ["day", 86400],
  ["hour", 3600],
  ["minute", 60],
  ["second", 1],
];

/**
 * A Go duration ("15m", "1h30m0s", "24h0m0s") in words: "15 minutes",
 * "1 hour 30 minutes", "1 day". "never" stays "never"; anything else is
 * returned unchanged.
 */
export function humanDuration(value: string | undefined): string {
  if (value === undefined || value === "") return "";
  if (value === "never") return "never";
  const parts = Array.from(value.matchAll(/(\d+(?:\.\d+)?)(h|ms|m|s)/g));
  if (parts.length === 0 || parts.map((p) => p[0]).join("") !== value) return value;
  const factor: Record<string, number> = { h: 3600, m: 60, s: 1, ms: 0.001 };
  let seconds = Math.round(parts.reduce((sum, p) => sum + Number(p[1]) * (factor[p[2] ?? "s"] ?? 0), 0));
  if (seconds === 0) return "0 seconds";
  const words: string[] = [];
  for (const [unit, size] of durationUnits) {
    const n = Math.floor(seconds / size);
    if (n > 0) {
      words.push(`${n} ${unit}${n === 1 ? "" : "s"}`);
      seconds -= n * size;
    }
    if (words.length === 2) break;
  }
  return words.join(" ");
}
