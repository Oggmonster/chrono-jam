import { describe, expect, it } from "vitest";

import { createClockSample, pickClockSample } from "~/lib/server-clock";

describe("server clock", () => {
  it("measures how far the device clock is off", () => {
    expect(createClockSample(100_050, 40_000, 40_100).offsetMs).toBe(60_000);
  });

  it("prefers the fastest request until it gets old", () => {
    const fast = createClockSample(1_000, 0, 40);
    const slow = createClockSample(2_000, 1_000, 1_900);
    expect(pickClockSample(fast, slow)).toBe(fast);
    expect(pickClockSample(slow, fast)).toBe(fast);

    const later = createClockSample(100_000, 99_000, 99_900);
    expect(pickClockSample(fast, later)).toBe(later);
  });
});
