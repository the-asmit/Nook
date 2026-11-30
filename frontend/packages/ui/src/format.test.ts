import { describe, expect, it } from "vitest";

import { bytes, cpu, duration, humanDuration, relativeTime, short } from "./format";

describe("format", () => {
  it("formats sizes, CPU, durations and digests", () => {
    expect(bytes(512 * 1024 * 1024)).toBe("512 MB");
    expect(bytes(1.5 * 1024 ** 3)).toBe("1.5 GB");
    expect(cpu(500)).toBe("0.5 CPU");
    expect(duration("2026-11-27T10:00:00Z", "2026-11-27T10:01:12Z")).toBe("1m 12s");
    expect(duration("2026-11-27T10:00:00Z", null)).toBe("");
    expect(short("sha256:0123456789abcdef0123")).toBe("0123456789ab");
  });

  it("says when something happened relative to now", () => {
    const now = Date.parse("2026-11-27T12:00:00Z");
    expect(relativeTime("2026-11-27T11:59:50Z", now)).toBe("just now");
    expect(relativeTime("2026-11-27T11:55:00Z", now)).toBe("5 min. ago");
    expect(relativeTime(null, now)).toBe("never");
  });
});

describe("humanDuration", () => {
  it("says Go durations in words", () => {
    expect(humanDuration("15m")).toBe("15 minutes");
    expect(humanDuration("1h30m0s")).toBe("1 hour 30 minutes");
    expect(humanDuration("24h0m0s")).toBe("1 day");
    expect(humanDuration("168h0m0s")).toBe("7 days");
    expect(humanDuration("1m0s")).toBe("1 minute");
    expect(humanDuration("never")).toBe("never");
    expect(humanDuration("soon")).toBe("soon");
  });
});
