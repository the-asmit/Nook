import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { LogView, utcStamp } from "./LogView";

describe("LogView", () => {
  it("names the time zone of its times and gives each one in UTC", () => {
    render(
      <LogView
        showTime
        label="Logs"
        empty="None"
        lines={[{ id: 1, time: "2026-12-13T10:26:44.008666336Z", stream: "stderr", text: "listening" }]}
      />,
    );
    const zone = new Intl.DateTimeFormat(undefined, { timeZoneName: "short" })
      .formatToParts(new Date())
      .find((p) => p.type === "timeZoneName")?.value;
    expect(screen.getByText(`Time (${zone ?? "local time"})`)).toBeInTheDocument();
    expect(screen.getByText("listening").previousSibling?.previousSibling).toHaveAttribute(
      "title",
      "2026-12-13 10:26:44.008 UTC",
    );
  });

  it("leaves a time it cannot read as it is", () => {
    expect(utcStamp("soon")).toBe("soon");
  });
});
