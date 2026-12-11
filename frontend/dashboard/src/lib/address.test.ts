import { describe, expect, it } from "vitest";

import { addressParts } from "./address";

describe("addressParts", () => {
  it("splits an app address after its separators and keeps every character", () => {
    const url = "http://web--team.apps.localhost:8090/";
    expect(addressParts(url)).toEqual(["http://", "web--", "team.", "apps.", "localhost:8090/"]);
    expect(addressParts(url).join("")).toBe(url);
  });
});
