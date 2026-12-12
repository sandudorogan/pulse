// Where things sit in time: festival nights, the visible window, the live playlist.
import type { ScheduleSlot, Segment } from '@pulse/shared';

export interface Range {
  from: number;
  to: number;
}

type Slot = Pick<ScheduleSlot, 'night' | 'stage' | 'startsAt' | 'endsAt'>;

const festivalDate = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Bucharest', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23',
});

export function nightOf(ms: number, slots: Slot[]) {
  const event = slots.find(s => s.startsAt <= ms && ms < s.endsAt);
  if (event) return event.night;
  const { year, month, day, hour } = Object.fromEntries(festivalDate.formatToParts(ms).map(p => [p.type, Number(p.value)]));
  const date = Date.UTC(year, month - 1, day - (hour < 12 ? 1 : 0));
  return new Date(date).toISOString().slice(0, 10);
}

/** Infer a stage from the recording time only when the schedule is unambiguous. */
export function clipStage(ms: number, label: string | undefined, slots: Slot[]) {
  if (label && slots.some(s => s.stage === label)) return label;
  const active = new Set(slots.filter(s => s.startsAt <= ms && ms < s.endsAt).map(s => s.stage));
  return active.size === 1 ? [...active][0] : undefined;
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

/** Round clock marks, at most `most` across the window, and their spacing. */
export function ticks({ from, to }: Range, most = 10): { marks: number[]; step: number } {
  const step =
    [5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600, 7200, 10800].map((s) => s * 1000).find((s) => (to - from) / s <= most) ??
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

/** Footage further apart than this counts as separate stretches. */
const STRETCH_BREAK_MS = 5 * 60_000;

/**
 * The stretch of stage footage the editor opens on: where the camera has footage, and of
 * several separate stretches the one with the most clips (the latest on a tie). Null with none.
 */
export function footageStretch(segments: Segment[], clipTimes: number[]): Range | null {
  const runs: Range[] = [];
  for (const s of [...segments].sort((a, b) => a.startedAt - b.startedAt)) {
    const run = runs.at(-1);
    const to = s.startedAt + s.durationMs;
    if (run && s.startedAt - run.to <= STRETCH_BREAK_MS) run.to = Math.max(run.to, to);
    else runs.push({ from: s.startedAt, to });
  }
  const count = (r: Range) => clipTimes.filter((t) => t >= r.from && t <= r.to).length;
  return runs.reduce<Range | null>((best, r) => (!best || count(r) >= count(best) ? r : best), null);
}

/** Holes in the stage footage up to this long hold the last frame instead of going black. */
export const HOLD_GAP_MS = 5_000;

/**
 * Where the master feed should be to show the given moment. In a short hole between two
 * segments it holds the last frame before the hole (`held`), as a camera restarting between
 * segments leaves one. Null before the first segment, after the last, or in a longer hole.
 */
export function feedPosition(segments: Segment[], time: number): { seconds: number; held: boolean } | null {
  let before = 0;
  let end = -Infinity;
  for (const s of segments) {
    if (time >= s.startedAt && time < s.startedAt + s.durationMs) {
      return { seconds: (before + time - s.startedAt) / 1000, held: false };
    }
    // Not covered and before this segment: the moment is in the hole that ends here.
    if (time < s.startedAt) {
      return before > 0 && s.startedAt - end <= HOLD_GAP_MS ? { seconds: Math.max(0, before / 1000 - 0.05), held: true } : null;
    }
    before += s.durationMs;
    end = Math.max(end, s.startedAt + s.durationMs);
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
