import { expect, test } from 'bun:test';
import { groupClips } from '../src/groupClips';
import { timelineOwners, timelineRows } from '../src/timelineRows';

const slot = { id: 'set', startsAt: 10, endsAt: 20 };
const clips = [10, 17, 20].map(recordedAt => ({ id: String(recordedAt), recordedAt }));
const events = groupClips([slot], clips);

test('grouped videos stay in the event and unmatched videos keep their own row', () => {
  const rows = timelineRows(events, true, 15);
  expect(rows.map(row => row.key)).toEqual(['slot-set', 'now', 'clip-20']);
  expect(rows[0].videos).toEqual(clips.slice(0, 2));
});

test('inline videos follow the event at recording time and retain their event label', () => {
  const rows = timelineRows(events, false, 15);
  expect(rows.map(row => row.key)).toEqual(['slot-set', 'clip-10', 'now', 'clip-17', 'clip-20']);
  expect(rows[0].videos).toEqual([]);
  expect(rows[1].event).toBe(slot);
  expect(rows[3].event).toBe(slot);
  expect(rows[4].event).toBeUndefined();
});

test('the event surface spans Now only between its own rows', () => {
  expect(timelineOwners(timelineRows(events, false, 15))).toEqual([slot, slot, slot, slot, undefined]);
  expect(timelineOwners(timelineRows(events, false, 19))).toEqual([slot, slot, slot, undefined, undefined]);
});
