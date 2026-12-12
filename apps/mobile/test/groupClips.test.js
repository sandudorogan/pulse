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

test('the shortest active event wins even when the clip names the longer programme', () => {
  const set = { ...side, startsAt: 12, endsAt: 14 };
  const clips = [12, 14].map(recordedAt => ({ recordedAt, label: 'Main' }));
  for (const slots of [[main, set], [set, main]]) {
    const { groups } = groupClips(slots, clips);
    expect(groups.get(set)).toEqual([clips[0]]);
    expect(groups.get(main)).toEqual([clips[1]]);
  }
});

test('team milestones divide a long programme without spilling into the next event', () => {
  const noon = { ...side, startsAt: 12, endsAt: 12 };
  const evening = { ...side, startsAt: 18, endsAt: 18 };
  const next = { ...main, startsAt: 20, endsAt: 30 };
  const clips = [11, 12, 17, 18, 20].map(recordedAt => ({ recordedAt }));
  const { groups } = groupClips([evening, main, next, noon], clips);
  expect(groups.get(main)).toEqual([clips[0]]);
  expect(groups.get(noon)).toEqual(clips.slice(1, 3));
  expect(groups.get(evening)).toEqual([clips[3]]);
  expect(groups.get(next)).toEqual([clips[4]]);
});
