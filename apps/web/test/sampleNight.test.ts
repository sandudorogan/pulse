import { expect, test } from 'bun:test';
import { demoNight as sampleNightFor } from '../src/sampleNight';

const opened = Date.parse('2027-08-21T20:42:00Z');
const night = sampleNightFor(opened);
const min = 60_000;

test('the same moment always gives the same night', () => {
  expect(sampleNightFor(opened)).toEqual(night);
});

test('when the page opens there are alerts in the last 10 minutes, and more to come', () => {
  expect(night.prompts.filter((p) => p.createdAt <= opened && p.createdAt >= opened - 10 * min).length).toBeGreaterThanOrEqual(2);
  expect(night.prompts.filter((p) => p.createdAt > opened && p.createdAt <= opened + 10 * min).length).toBeGreaterThanOrEqual(2);
  expect(Math.max(...night.prompts.map((p) => p.createdAt))).toBeGreaterThan(opened + 100 * min);
});

test('a headliner is playing on each stage when the page opens', () => {
  for (const stage of ['Main Stage', 'Secondary Stage']) {
    expect(night.slots.some((s) => s.stage === stage && s.startsAt <= opened && opened < s.endsAt)).toBe(true);
  }
  expect(night.startsAt).toBe(Math.min(...night.slots.map((s) => s.startsAt)));
});

test('clips come oldest first, each after its alert reached zero, and match the alert counts', () => {
  for (let i = 1; i < night.clips.length; i++) expect(night.clips[i]!.recordedAt).toBeGreaterThanOrEqual(night.clips[i - 1]!.recordedAt);
  for (const p of night.prompts) {
    const own = night.clips.filter((c) => c.promptId === p.promptId);
    expect(own).toHaveLength(p.counts.clips);
    expect(own.every((c) => c.recordedAt >= p.showAt)).toBe(true);
    expect(own.filter((c) => c.late)).toHaveLength(p.counts.late);
    expect(p.counts.receivedBeforeShowAt).toBeLessThanOrEqual(p.counts.sent);
    expect(own.length).toBeLessThan(p.counts.sent);
  }
});

test('30,000 people take part and nobody films twice for one alert', () => {
  expect(night.people).toBe(30_000);
  for (const p of night.prompts.slice(0, 5)) {
    const own = night.clips.filter((c) => c.promptId === p.promptId);
    expect(new Set(own.map((c) => c.deviceId)).size).toBe(own.length);
  }
});
