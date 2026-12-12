import { expect, test } from 'bun:test';
import { blockFor, busyBlocks } from '../src/busy';

const min = 60_000;
const t0 = Date.parse('2026-12-12T12:40:00Z');

test('no window, no blocks', () => {
  expect(busyBlocks([t0], t0, t0 - 1, min)).toEqual([]);
});

test('every block in the window shows, empty ones too', () => {
  const blocks = busyBlocks([], t0, t0 + 10 * min, min);
  expect(blocks).toHaveLength(11);
  expect(blocks.every((b) => b.count === 0)).toBe(true);
});

test('one busy minute is one bar among the rest of the window', () => {
  const blocks = busyBlocks([t0 + 47_000, t0 + 48_000, t0 + 55_000], t0 - 9 * min, t0 + min - 1, min);
  expect(blocks).toHaveLength(10);
  expect(blocks.at(-1)).toEqual({ at: t0, count: 3 });
  expect(blocks.slice(0, -1).every((b) => b.count === 0)).toBe(true);
});

test('videos outside the window are left out, each inside counted once', () => {
  const times = [t0 - 1, t0, t0 + 4 * min, t0 + 5 * min, t0 + 10 * min + 1];
  const blocks = busyBlocks(times, t0, t0 + 10 * min, 5 * min);
  expect(blocks.reduce((n, b) => n + b.count, 0)).toBe(3);
  expect(blocks.map((b) => b.count)).toEqual([2, 1, 0]);
});

test('block size follows the window', () => {
  expect(blockFor(10 * min)).toBe(min);
  expect(blockFor(30 * min)).toBe(min);
  expect(blockFor(60 * min)).toBe(2 * min);
  expect(blockFor(6 * 60 * min)).toBe(10 * min);
});
