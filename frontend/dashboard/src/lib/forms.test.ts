import { describe, expect, it } from "vitest";

import { parseLabels } from "../pages/admin/NodeLabels";
import { parseEmails } from "../pages/app/Access";
import { nameError } from "../pages/app/Environment";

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
