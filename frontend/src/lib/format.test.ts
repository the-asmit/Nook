import { describe, expect, it } from "vitest";

import { parseEmails } from "../pages/app/Access";
import { nameError } from "../pages/app/Environment";
import { parseLabels } from "../pages/admin/Nodes";
import { bytes, cpu, duration, relativeTime, short } from "./format";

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

describe("form parsing", () => {
  it("splits pasted emails and drops duplicates", () => {
    expect(parseEmails("a@x.test, b@x.test\nb@x.test  c@x.test")).toEqual([
      "a@x.test",
      "b@x.test",
      "c@x.test",
    ]);
  });

  it("checks variable names like the server", () => {
    expect(nameError("DATABASE_URL")).toBe("");
    expect(nameError("1ABC")).not.toBe("");
    expect(nameError("NOOK_APP")).toContain("reserved");
    expect(nameError("PORT")).toContain("reserved");
  });

  it("reads node labels as key=value lines", () => {
    expect(parseLabels("nook.database=true\n\n zone = a ")).toEqual({
      labels: { "nook.database": "true", zone: "a" },
      error: "",
    });
    expect(parseLabels("broken").error).toContain("key=value");
  });
});

describe("compareTimes", () => {
  it("orders Docker's nanosecond times, whatever their number of digits", async () => {
    const { compareTimes } = await import("../pages/app/Logs");
    expect(compareTimes("2026-11-28T06:23:46.31511911Z", "2026-11-28T06:23:46.249537998Z")).toBe(1);
    expect(compareTimes("2026-11-28T06:23:46.2495Z", "2026-11-28T06:23:46.249500000Z")).toBe(0);
    expect(compareTimes("2026-11-28T06:23:46Z", "2026-11-28T06:23:46.000000001Z")).toBe(-1);
  });
});
