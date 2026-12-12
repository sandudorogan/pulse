// Clock sync maths. See docs/tech-spec.md section 4.
export interface ClockSample {
  /** Phone clock when the request left. */
  sentAt: number;
  /** Phone clock when the answer arrived. */
  receivedAt: number;
  /** Server clock from GET /time. */
  serverNow: number;
}

/** Offset = server time - phone time, from the sample with the shortest round trip. */
export function offsetFromSamples(samples: ClockSample[]): number {
  if (samples.length === 0) throw new Error('no clock samples');
  let best = samples[0]!;
  for (const s of samples) {
    if (s.receivedAt - s.sentAt < best.receivedAt - best.sentAt) best = s;
  }
  const roundTrip = best.receivedAt - best.sentAt;
  return Math.round(best.serverNow + roundTrip / 2 - best.receivedAt);
}

/** Server time -> the same instant on a phone's clock. */
export function toDeviceTime(serverTime: number, clockOffsetMs: number): number {
  return serverTime - clockOffsetMs;
}

/** Phone time -> server time. */
export function toServerTime(deviceTime: number, clockOffsetMs: number): number {
  return deviceTime + clockOffsetMs;
}
