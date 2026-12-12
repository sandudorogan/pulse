import { expect, test } from 'bun:test';
import { groupClips } from '../src/groupClips';

const main = { stage: 'Main', startsAt: 10, endsAt: 20 };
const side = { ...main, stage: 'Side' };

test('group by recording time, including the start and excluding the end', () => {
  const clips = [20, 15, 10, 9].map(recordedAt => ({ recordedAt }));
  const next = { ...main, startsAt: 20, endsAt: 30 };
  const { groups, standalone } = groupClips([main, next], clips);
  expect(groups.get(main)).toEqual([clips[2], clips[1]]);
  expect(groups.get(next)).toEqual([clips[0]]);
  expect(standalone).toEqual([clips[3]]);
});

test('overlapping events require a unique stage match', () => {
  const video = { recordedAt: 12, label: 'Side' };
  const unknown = { recordedAt: 13, label: '' };
  const { groups, standalone } = groupClips([main, side], [video, unknown]);
  expect(groups.get(main)).toEqual([]);
  expect(groups.get(side)).toEqual([video]);
  expect(standalone).toEqual([unknown]);
  expect(groupClips([side, { ...side }], [video]).standalone).toEqual([video]);
});
