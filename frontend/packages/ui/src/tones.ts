// The status tones without React, so plain scripts (the website's
// illustrations) can change a status dot the way StatusLamp draws it.

/**
 * What a status means, which decides its dot color:
 * ok (running, ready), live (the deployment that serves: the accent),
 * busy (starting, waking, deploying: the accent, breathing),
 * sleep (sleeping), warn (needs attention), bad (crashed, dead),
 * fail (a deployment or start that failed), off (stopped, superseded,
 * canceled) and none (nothing yet: not deployed, pending).
 */
export type Tone = "ok" | "live" | "busy" | "sleep" | "warn" | "bad" | "fail" | "off" | "none";

/** The dot color of each tone, as a background class. */
export const lampColors: Record<Tone, string> = {
  ok: "bg-ok",
  live: "bg-accent",
  busy: "bg-busy nook-dot-busy",
  sleep: "bg-sleep nook-dot-rest",
  warn: "bg-warn",
  bad: "bg-bad",
  fail: "bg-fail",
  off: "bg-off",
  none: "border-[1.5px] border-off",
};

/** Every class of a status dot in this tone (StatusLamp draws the same). */
export function lampClass(tone: Tone): string {
  return `relative inline-block size-2 shrink-0 rounded-full transition-colors duration-200 ${lampColors[tone]}`;
}
