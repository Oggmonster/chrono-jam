import { describe, expect, it } from "vitest";

import { isIosDevice, isPlaybackAudible, pickPhoneAppDevice } from "~/lib/audio-output";

const iphoneUa =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
const macUa =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15";

describe("isIosDevice", () => {
  it("detects iPhones", () => {
    expect(isIosDevice({ userAgent: iphoneUa, platform: "iPhone", maxTouchPoints: 5 })).toBe(true);
  });

  it("detects iPads that identify as a Mac", () => {
    expect(isIosDevice({ userAgent: macUa, platform: "MacIntel", maxTouchPoints: 5 })).toBe(true);
  });

  it("does not flag a real Mac", () => {
    expect(isIosDevice({ userAgent: macUa, platform: "MacIntel", maxTouchPoints: 0 })).toBe(false);
  });
});

describe("pickPhoneAppDevice", () => {
  const laptop = { id: "laptop", name: "Laptop", type: "Computer", isActive: true };
  const idlePhone = { id: "idle", name: "Old phone", type: "Smartphone", isActive: false };
  const activePhone = { id: "active", name: "iPhone", type: "Smartphone", isActive: true };

  it("prefers the phone that is already playing", () => {
    expect(pickPhoneAppDevice([laptop, idlePhone, activePhone])?.id).toBe("active");
  });

  it("falls back to an idle phone", () => {
    expect(pickPhoneAppDevice([laptop, idlePhone])?.id).toBe("idle");
  });

  it("never picks computers or ChronoJam's own player", () => {
    const self = { id: "self", name: "ChronoJam Host Player", type: "Smartphone", isActive: true };
    expect(pickPhoneAppDevice([laptop, self])).toBeNull();
  });
});

describe("isPlaybackAudible", () => {
  it("needs the position to move while unpaused", () => {
    expect(isPlaybackAudible({ paused: false, position: 100 }, { paused: false, position: 350 })).toBe(true);
    expect(isPlaybackAudible({ paused: false, position: 100 }, { paused: false, position: 100 })).toBe(false);
    expect(isPlaybackAudible({ paused: true, position: 100 }, { paused: false, position: 350 })).toBe(false);
    expect(isPlaybackAudible(null, { paused: false, position: 350 })).toBe(false);
  });
});
