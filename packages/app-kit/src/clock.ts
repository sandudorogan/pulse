import { offsetFromSamples, type ClockSample } from '@pulse/shared';
import type { PulseApi } from './api';

/** Runs GET /time `count` times and returns server time minus phone time, in ms. */
export async function syncClock(api: PulseApi, count = 5): Promise<{ offsetMs: number; bestRoundTripMs: number }> {
  const samples: ClockSample[] = [];
  for (let i = 0; i < count; i++) {
    try {
      const sentAt = Date.now();
      const { now } = await api.time();
      samples.push({ sentAt, receivedAt: Date.now(), serverNow: now });
    } catch {
      // A lost sample is fine as long as one arrives.
    }
  }
  if (samples.length === 0) throw new Error('Clock sync failed: the server did not answer');
  const best = Math.min(...samples.map((s) => s.receivedAt - s.sentAt));
  return { offsetMs: offsetFromSamples(samples), bestRoundTripMs: best };
}
