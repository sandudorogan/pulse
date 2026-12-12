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

/** Tick label: seconds only when the marks are closer than a minute. */
export const tickLabel = (ms: number, step: number) =>
  step < 60_000 ? new Date(ms).toLocaleTimeString('en-GB') : hourMinute(ms);

/** Shortest window the timeline zooms to. */
export const MIN_ZOOM_MS = 20_000;

/** The range scaled around `at` (its middle by default), never shorter than MIN_ZOOM_MS. */
export function scaled({ from, to }: Range, factor: number, at = (from + to) / 2): Range {
  const span = Math.max(MIN_ZOOM_MS, (to - from) * factor);
  const share = (at - from) / (to - from);
  return { from: at - span * share, to: at + span * (1 - share) };
}

/** A zoom request kept inside the night: null means the whole night. */
export function within(range: Range, full: Range): Range | null {
  if (range.to - range.from >= full.to - full.from) return null;
  const shift = Math.max(0, full.from - range.from) - Math.max(0, range.to - full.to);
  return { from: range.from + shift, to: range.to + shift };
}

/** Everything given, with a little room on each side. Null when there is nothing. */
export function windowOf(ranges: Range[]): Range | null {
  if (!ranges.length) return null;
  const from = Math.min(...ranges.map((r) => r.from));
  const to = Math.max(...ranges.map((r) => r.to));
  const pad = Math.max(30_000, (to - from) * 0.02);
  return { from: from - pad, to: to + pad };
}

/** Round clock marks, at most ten across the window, and their spacing. */
export function ticks({ from, to }: Range): { marks: number[]; step: number } {
  const step =
    [5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600, 7200, 10800].map((s) => s * 1000).find((s) => (to - from) / s <= 10) ??
    360 * 60_000;
  const marks: number[] = [];
  for (let t = Math.ceil(from / step) * step; t <= to; t += step) marks.push(t);
  return { marks, step };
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

/** The moment shown `seconds` into the live playlist: the reverse of playlistPosition. */
export function momentAt(segments: Segment[], seconds: number): number | null {
  let before = 0;
  for (const s of segments) {
    if (seconds * 1000 < before + s.durationMs) return s.startedAt + seconds * 1000 - before;
    before += s.durationMs;
  }
  const last = segments.at(-1);
  return last ? last.startedAt + last.durationMs : null;
}
