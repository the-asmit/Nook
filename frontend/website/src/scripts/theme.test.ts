import { afterEach, describe, expect, it, vi } from "vitest";

import { shownTheme } from "./theme";

describe("shownTheme", () => {
  afterEach(() => {
    delete document.documentElement.dataset["theme"];
    vi.unstubAllGlobals();
  });

  it("is the picked theme, or the system's without a choice", () => {
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("dark"), media: q }));
    expect(shownTheme()).toBe("dark");
    document.documentElement.dataset["theme"] = "light";
    expect(shownTheme()).toBe("light");
  });
});
