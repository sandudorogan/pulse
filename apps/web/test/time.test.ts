import { expect, test } from 'bun:test';
import type { Segment } from '@pulse/shared';
import { clipStage, feedPosition, footageStretch, momentAt, nightOf, playlistPosition } from '../src/editor/time';

const night = '2026-12-12';
const startsAt = Date.parse('2026-12-12T08:00:00+02:00');
const endsAt = Date.parse('2026-12-13T10:00:00+02:00');
const programme = { night, stage: 'Official programme', startsAt, endsAt };
const noon = Date.parse('2026-12-12T12:00:00+02:00');
const marker = { night, stage: 'Team', startsAt: noon, endsAt: noon };

test('morning footage belongs to the event, otherwise the previous night', () => {
  expect(nightOf(startsAt, [programme])).toBe(night);
  expect(nightOf(startsAt - 1, [programme])).toBe('2026-12-11');
  expect(nightOf(endsAt - 1, [programme])).toBe(night);
  expect(nightOf(noon, [])).toBe(night);
});

test('manual clips and unmatched prompt names follow the only active stage', () => {
  for (const label of [undefined, 'Main Stage', 'Secondary Stage']) {
    expect(clipStage(noon, label, [programme, marker])).toBe(programme.stage);
  }
  expect(clipStage(endsAt, undefined, [programme])).toBeUndefined();
});

test('overlapping stages require an explicit match', () => {
  const slots = [programme, { ...programme, stage: 'Garden' }];
  expect(clipStage(noon, 'Garden', slots)).toBe('Garden');
  expect(clipStage(noon, undefined, slots)).toBeUndefined();
});

test('the master playhead skips downtime and keeps the recording time after backfill', () => {
  const part = (seq: number, offset: number) => ({
    id: String(seq), deviceId: 'master', seq, startedAt: noon + offset, durationMs: 6000, fileUrl: '', thumbUrl: null,
  });
  const feed = [part(1, 0), part(3, 60_000)];
  expect(playlistPosition(feed, noon + 6000)).toBeNull();
  expect(playlistPosition(feed, noon + 59_999)).toBeNull();
  expect(momentAt(feed, 6)).toBe(noon + 60_000);
  expect(playlistPosition(feed, noon + 61_500)).toBe(7.5);

  feed.splice(1, 0, part(2, 6000));
  expect(playlistPosition(feed, noon + 61_500)).toBe(13.5);
  expect(momentAt(feed, 13.5)).toBe(noon + 61_500);
});

test('a short hole between segments holds the last frame; a long one is a gap', () => {
  const seg = (seq: number, startedAt: number, durationMs: number) =>
    ({ id: String(seq), deviceId: 'cam', seq, startedAt, durationMs, fileUrl: '', thumbUrl: null }) as Segment;
  // 0-4 s, hole of 2 s, 6-12 s (overlapping 10-13 s), hole of 7 s, 20-26 s.
  const segments = [seg(1, 0, 4000), seg(2, 6000, 6000), seg(3, 10_000, 3000), seg(4, 20_000, 6000)];
  expect(feedPosition(segments, 1000)).toEqual({ seconds: 1, held: false });
  expect(feedPosition(segments, 5000)).toEqual({ seconds: 3.95, held: true });
  expect(feedPosition(segments, 6500)).toEqual({ seconds: 4.5, held: false });
  expect(feedPosition(segments, 12_500)).toEqual({ seconds: 12.5, held: false });
  expect(feedPosition(segments, 15_000)).toBeNull();
  expect(feedPosition(segments, -1)).toBeNull();
  expect(feedPosition(segments, 30_000)).toBeNull();
});

test('the editor opens on the stretch of footage with the most clips', () => {
  const seg = (seq: number, startedAt: number, durationMs: number) =>
    ({ id: String(seq), deviceId: 'cam', seq, startedAt, durationMs, fileUrl: '', thumbUrl: null }) as Segment;
  const min = 60_000;
  const segments = [seg(1, 0, 60_000), seg(2, 62_000, 60_000), seg(3, 120 * min, 2 * min)];
  expect(footageStretch(segments, [30_000, 90_000])).toEqual({ from: 0, to: 122_000 });
  expect(footageStretch(segments, [121 * min])).toEqual({ from: 120 * min, to: 122 * min });
  expect(footageStretch(segments, [])).toEqual({ from: 120 * min, to: 122 * min });
  expect(footageStretch([], [1])).toBeNull();
});
