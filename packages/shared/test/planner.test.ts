import { describe, expect, test } from 'bun:test';
import { planBatches, type PlanInput } from '../src/planner';

const HOUR = 3_600_000;
const start = Date.UTC(2026, 11, 12, 16);
const input: PlanInput = {
  users: 30_000, batchSize: 4_000, maxPerUser: 3, nightStart: start, nightEnd: start + 8 * HOUR,
  keyMoments: [start + 4 * HOUR, start + 6 * HOUR], randomMoments: 14, seed: 1,
};

describe('batch planner', () => {
  test('gives the same plan for the same seed, another for another', () => {
    expect(planBatches(input)).toEqual(planBatches(input));
    expect(planBatches({ ...input, seed: 2 })).not.toEqual(planBatches(input));
  });

  test('reaches everyone in the demo night', () => {
    const plan = planBatches(input);
    expect(plan.coverage).toMatchObject({ reached: 1, minPerUser: 2, maxPerUser: 2, avgPerUser: 2 });
    expect(plan.moments.filter((m) => m.kind === 'key')).toHaveLength(2);
    expect(plan.moments.slice(0, 8).map((m) => m.size)).toEqual([4000, 4000, 4000, 4000, 4000, 4000, 4000, 2000]);
  });

  test('never breaks the rules, whatever the input', () => {
    for (let seed = 0; seed < 200; seed++) {
      const users = 1 + ((seed * 977) % 20_000);
      const plan = planBatches({ ...input, users, batchSize: 1000 + (seed % 5) * 1500, randomMoments: seed % 60, maxPerUser: 9, seed });
      const times = new Map<number, number[]>();
      for (const m of plan.moments) {
        expect(m.time).toBeGreaterThanOrEqual(input.nightStart);
        expect(m.time).toBeLessThanOrEqual(input.nightEnd);
        times.set(m.batch, [...(times.get(m.batch) ?? []), m.time]);
      }
      for (const list of times.values()) {
        expect(list.length).toBeLessThanOrEqual(3);
        for (let i = 1; i < list.length; i++) expect(list[i]! - list[i - 1]!).toBeGreaterThanOrEqual(30 * 60_000);
      }
      const batches = Math.ceil(users / (1000 + (seed % 5) * 1500));
      if (plan.moments.length >= batches) expect(plan.coverage.reached).toBe(1);
    }
  });

  test('says when there are too few moments to reach everyone', () => {
    const plan = planBatches({ ...input, keyMoments: [], randomMoments: 4 });
    expect(plan.coverage.reached).toBeCloseTo(16_000 / 30_000);
    expect(plan.coverage.minPerUser).toBe(0);
  });

  test('skips moments that would prompt the same people too soon', () => {
    const plan = planBatches({ ...input, users: 100, keyMoments: [start, start + 60_000], randomMoments: 0 });
    expect(plan.moments).toHaveLength(1);
    expect(plan.skipped).toBe(1);
  });

  test('copes with a night shorter than a minute', () => {
    const plan = planBatches({ ...input, nightStart: start + 30_000, nightEnd: start + 40_000, keyMoments: [], randomMoments: 3 });
    for (const m of plan.moments) expect(m.time - start).toBeGreaterThanOrEqual(30_000);
  });

  test('refuses an empty night', () => {
    expect(() => planBatches({ ...input, nightEnd: input.nightStart })).toThrow();
  });
});
