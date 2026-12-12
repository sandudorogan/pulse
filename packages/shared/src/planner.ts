// Who gets prompted when, for the simulation page. Spec section 4, "Batch planner".
// A pure function: the same input always gives the same plan.
import { MAX_PROMPTS_PER_NIGHT, MIN_MINUTES_BETWEEN_PROMPTS } from './constants';
import type { PromptKind } from './types';

export interface PlanInput {
  users: number;
  batchSize: number;
  /** Prompts per person for the night. Never more than MAX_PROMPTS_PER_NIGHT. */
  maxPerUser: number;
  /** UTC ms. */
  nightStart: number;
  nightEnd: number;
  /** UTC ms. */
  keyMoments: number[];
  randomMoments: number;
  seed: number;
}

export interface PlannedMoment {
  time: number;
  kind: PromptKind;
  /** Which batch is prompted, counted from 0. */
  batch: number;
  size: number;
}

export interface Plan {
  moments: PlannedMoment[];
  /** Moments nobody could take without breaking a rule. */
  skipped: number;
  coverage: {
    /** Share of users with at least one prompt, 0 to 1. */
    reached: number;
    minPerUser: number;
    avgPerUser: number;
    maxPerUser: number;
  };
}

/** Small seeded generator (mulberry32), 0 up to 1. */
function random(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A time from a bell curve peaking mid-night, redrawn until it falls inside the night. */
function bellTime(next: () => number, start: number, end: number): number {
  const middle = (start + end) / 2;
  const spread = (end - start) / 6;
  for (;;) {
    const normal = Math.sqrt(-2 * Math.log(1 - next())) * Math.cos(2 * Math.PI * next());
    const time = middle + normal * spread;
    // Whole minutes, without leaving a night that starts or ends between two.
    if (time >= start && time <= end) return Math.min(end, Math.max(start, Math.round(time / 60_000) * 60_000));
  }
}

/**
 * The users are thought of as shuffled once and cut into batches; each moment takes
 * the next batch and wraps around. Only batch numbers matter for the plan, so the
 * seed decides the random moments and no list of users is built.
 */
export function planBatches(input: PlanInput): Plan {
  const { users, batchSize, nightStart, nightEnd } = input;
  if (!(users >= 1) || !(batchSize >= 1)) throw new Error('users and batchSize must be at least 1');
  if (!(nightEnd > nightStart)) throw new Error('the night must end after it starts');

  const cap = Math.max(0, Math.min(input.maxPerUser, MAX_PROMPTS_PER_NIGHT));
  const gap = MIN_MINUTES_BETWEEN_PROMPTS * 60_000;
  const next = random(input.seed);
  const wanted: { time: number; kind: PromptKind }[] = [
    ...input.keyMoments.map((time) => ({ time, kind: 'key' as const })),
    ...Array.from({ length: Math.max(0, input.randomMoments) }, () => ({
      time: bellTime(next, nightStart, nightEnd),
      kind: 'random' as const,
    })),
  ].sort((a, b) => a.time - b.time);

  const count = Math.ceil(users / batchSize);
  const sizes = Array.from({ length: count }, (_, i) => Math.min(batchSize, users - i * batchSize));
  const prompts = sizes.map(() => 0);
  const last = sizes.map(() => -Infinity);
  const moments: PlannedMoment[] = [];
  let skipped = 0;
  let batch = 0;

  for (const moment of wanted) {
    // The batch in turn has waited longest, so if it cannot take this moment none can.
    if (prompts[batch]! >= cap || moment.time - last[batch]! < gap) {
      skipped++;
      continue;
    }
    prompts[batch]!++;
    last[batch] = moment.time;
    moments.push({ ...moment, batch, size: sizes[batch]! });
    batch = (batch + 1) % count;
  }

  const total = moments.reduce((sum, m) => sum + m.size, 0);
  const reached = sizes.reduce((sum, size, i) => sum + (prompts[i]! > 0 ? size : 0), 0);
  return {
    moments,
    skipped,
    coverage: {
      reached: reached / users,
      minPerUser: Math.min(...prompts),
      avgPerUser: total / users,
      maxPerUser: Math.max(...prompts),
    },
  };
}
