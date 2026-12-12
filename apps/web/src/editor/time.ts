// Where things sit in time: festival nights, the visible window, the live playlist.
import type { Segment } from '@pulse/shared';

export interface Range {
  from: number;
  to: number;
}

const HALF_DAY = 12 * 3600_000;
const two = (n: number) => String(n).padStart(2, '0');

/** A night runs noon to noon, so a 01:00 set belongs to the evening before. */
export function nightOf(ms: number): string {
  const d = new Date(ms - HALF_DAY);
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
}

export const hourMinute = (ms: number) =>
  new Date(ms).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });

/** Everything given, with a little room on each side. Null when there is nothing. */
export function windowOf(ranges: Range[]): Range | null {
  if (!ranges.length) return null;
  const from = Math.min(...ranges.map((r) => r.from));
  const to = Math.max(...ranges.map((r) => r.to));
  const pad = Math.max(30_000, (to - from) * 0.02);
  return { from: from - pad, to: to + pad };
}

/** Round clock marks, at most ten across the window. */
export function ticks({ from, to }: Range): number[] {
  const step =
    [1, 2, 5, 10, 15, 30, 60, 120, 180].map((m) => m * 60_000).find((s) => (to - from) / s <= 10) ??
    360 * 60_000;
  const marks: number[] = [];
  for (let t = Math.ceil(from / step) * step; t <= to; t += step) marks.push(t);
  return marks;
}

export function countBins(times: number[], { from, to }: Range, bins: number): number[] {
  const counts = new Array<number>(bins).fill(0);
  for (const t of times) {
    const i = Math.floor(((t - from) / (to - from)) * bins);
    if (i >= 0 && i < bins) counts[i]! += 1;
  }
  return counts;
}

/**
 * Seconds into the live playlist that show the given moment, or null when no
 * camera footage covers it. `segments` must be in playlist order (start time).
 */
export function playlistPosition(segments: Segment[], time: number): number | null {
  let before = 0;
  for (const s of segments) {
    if (time >= s.startedAt && time < s.startedAt + s.durationMs) return (before + time - s.startedAt) / 1000;
    before += s.durationMs;
  }
  return null;
}
