import { expect, test } from 'bun:test';
import { clipStage, momentAt, nightOf, playlistPosition } from '../src/editor/time';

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
