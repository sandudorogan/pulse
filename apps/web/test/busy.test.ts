import { expect, test } from 'bun:test';
import { busyBlocks, MIN_BLOCKS } from '../src/busy';

const min = 60_000;
const t0 = Date.parse('2026-12-12T12:40:00Z');

test('no videos, no blocks', () => {
  expect(busyBlocks([])).toEqual([]);
});

test('videos in one block still give an hour of blocks, the busy one last', () => {
  const blocks = busyBlocks([t0 + 47_000, t0 + 48_000, t0 + 55_000]);
  expect(blocks).toHaveLength(MIN_BLOCKS);
  expect(blocks.at(-1)).toEqual({ at: t0, count: 3 });
  expect(blocks.slice(0, -1).every((b) => b.count === 0)).toBe(true);
  expect(blocks[0]!.at).toBe(t0 - 55 * min);
});

test('blocks are 5 minutes apart with no gaps, and every video is counted once', () => {
  const times = [t0, t0 + 4 * min, t0 + 5 * min, t0 + 31 * min, t0 + 31 * min + 1];
  const blocks = busyBlocks(times);
  for (let i = 1; i < blocks.length; i++) expect(blocks[i]!.at - blocks[i - 1]!.at).toBe(5 * min);
  expect(blocks.reduce((n, b) => n + b.count, 0)).toBe(times.length);
  expect(blocks.find((b) => b.at === t0)!.count).toBe(2);
  expect(blocks.find((b) => b.at === t0 + 30 * min)!.count).toBe(2);
});

test('more than an hour of videos runs from the first block to the last', () => {
  const blocks = busyBlocks([t0, t0 + 100 * min]);
  expect(blocks[0]!.at).toBe(t0);
  expect(blocks.at(-1)!.at).toBe(t0 + 100 * min);
  expect(blocks).toHaveLength(21);
});

test('videos older than 3 hours before the newest are left out', () => {
  const blocks = busyBlocks([t0, t0 + 4 * 60 * min]);
  expect(blocks.reduce((n, b) => n + b.count, 0)).toBe(1);
  expect(blocks).toHaveLength(MIN_BLOCKS);
});
