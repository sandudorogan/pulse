import { expect, test } from 'bun:test';
import { clipStage, nightOf } from '../src/editor/time';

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
