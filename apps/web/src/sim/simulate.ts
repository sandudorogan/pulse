// Uploads after each moment of a batch plan. Spec section 10, "/sim".
import type { PlannedMoment } from '@pulse/shared';

const FILMS = 0.1;
const MEAN_WAIT_MS = 3 * 60_000;
export const MINUTE = 60_000;

/** Uploads per minute, counted from `start`, until the last one is in. */
export function uploadsPerMinute(moments: Pick<PlannedMoment, 'time' | 'size'>[], start: number, seed: number): number[] {
  let state = seed >>> 0 || 1;
  // xorshift32: small, and the same seed draws the same waits.
  const next = () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    state >>>= 0;
    return state / 4294967296;
  };
  const minutes: number[] = [];
  for (const moment of moments) {
    const films = Math.round(moment.size * FILMS);
    for (let i = 0; i < films; i++) {
      // Exponential waits: most upload soon, a few much later.
      const wait = -MEAN_WAIT_MS * Math.log(1 - next());
      const minute = Math.max(0, Math.floor((moment.time + wait - start) / MINUTE));
      while (minutes.length <= minute) minutes.push(0);
      minutes[minute]!++;
    }
  }
  return minutes;
}
