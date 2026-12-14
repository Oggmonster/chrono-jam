/**
 * Phones disagree about the time by seconds, sometimes minutes. Everything in a room is timed by the
 * server, so each device keeps an estimate of how far its own clock is off.
 */
export type ClockSample = { offsetMs: number; roundTripMs: number; takenAt: number };

const SAMPLE_MAX_AGE_MS = 60_000;

export function createClockSample(serverNow: number, sentAt: number, receivedAt: number): ClockSample {
  return {
    // The server read its clock roughly halfway through the request.
    offsetMs: serverNow - (sentAt + receivedAt) / 2,
    roundTripMs: receivedAt - sentAt,
    takenAt: receivedAt,
  };
}

/** Fast requests give the best estimate. An old one is replaced, in case the device clock changed. */
export function pickClockSample(current: ClockSample | null, next: ClockSample) {
  if (next.roundTripMs < 0) {
    return current;
  }
  if (
    !current ||
    next.roundTripMs <= current.roundTripMs ||
    Math.abs(next.takenAt - current.takenAt) > SAMPLE_MAX_AGE_MS
  ) {
    return next;
  }
  return current;
}

let sample: ClockSample | null = null;

export function noteServerTime(serverNow: number, sentAt: number, receivedAt: number) {
  if (Number.isFinite(serverNow) && serverNow > 0) {
    sample = pickClockSample(sample, createClockSample(serverNow, sentAt, receivedAt));
  }
}

export function serverNowMs() {
  return Date.now() + (sample?.offsetMs ?? 0);
}
