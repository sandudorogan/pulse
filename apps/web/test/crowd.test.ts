import type { Clip, PromptDetail } from '@pulse/shared';
import { expect, test } from 'bun:test';
import { AREAS, areaOf, byStand, filming, groups, hotspots, spotPeople, stageCrowds, stagePeople } from '../src/hotspots/crowd';
import { inStageFront } from '../src/hotspots/site';

const prompt = (promptId: string, createdAt: number, kind: 'key' | 'random' = 'random') =>
  ({ promptId, createdAt, showAt: createdAt + 15_000, kind, label: 'Main Stage', deliveries: [], counts: {} }) as unknown as PromptDetail;
const clip = (id: string, promptId: string, recordedAt: number) => ({ id, promptId, recordedAt }) as Clip;

const now = 1_800_000_000_000;
const from = now - 10 * 60_000;

test('only prompts fired in the window bring a crowd', () => {
  expect(filming([prompt('old', from - 1)], [], from, now)).toHaveLength(0);
  const crowd = filming([prompt('a', from + 1)], [], from, now);
  expect(crowd.length).toBeGreaterThanOrEqual(900);
  expect(crowd.length).toBeLessThan(1500);
});

test('the same prompt always gives the same crowd', () => {
  expect(filming([prompt('a', now)], [], from, now)).toEqual(filming([prompt('a', now)], [], from, now));
  expect(filming([prompt('a', now)], [], from, now)).not.toEqual(filming([prompt('b', now)], [], from, now));
});

test('Record now clips in the window join the crowd; a few prompt clips do not add to it', () => {
  const base = filming([prompt('a', now)], [], from, now).length;
  const clips = [clip('c1', 'a', now - 1000), clip('c2', '', now - 2000), clip('c3', '', from - 1)];
  expect(filming([prompt('a', now)], clips, from, now)).toHaveLength(base + 1);
});

test('a prompt with more clips than the simulated crowd counts every clip', () => {
  const many = Array.from({ length: 2000 }, (_, i) => clip(`m${i}`, 'a', now - 1000));
  expect(filming([prompt('a', now)], many, from, now)).toHaveLength(2000);
});

test('hotspots stay off the stage fronts and come busiest first', () => {
  const crowd = filming([prompt('a', now, 'key'), prompt('b', now - 60_000)], [], from, now);
  const found = hotspots(crowd);
  expect(found.length).toBeGreaterThan(0);
  expect(found.length).toBeLessThanOrEqual(5);
  for (const h of found) expect(inStageFront(h.at)).toBe(false);
  for (let i = 1; i < found.length; i++) expect(found[i]!.people).toBeLessThanOrEqual(found[i - 1]!.people);
  expect(found.every((h) => h.near.kind !== 'stage')).toBe(true);
});

test('no crowd, no hotspots', () => {
  expect(hotspots([])).toEqual([]);
});

test('an opened hotspot splits into groups that add up to its people', () => {
  const spots = filming([prompt('a', now, 'key'), prompt('b', now - 60_000)], [], from, now);
  for (const h of hotspots(spots)) {
    const list = groups(spotPeople(spots, h));
    expect(list.reduce((n, g) => n + g.count, 0)).toBe(h.people);
    expect(list.length).toBeGreaterThan(1);
    for (let i = 1; i < list.length; i++) expect(list[i]!.count).toBeLessThanOrEqual(list[i - 1]!.count);
  }
});

test('each stage has a crowd bigger than any sponsor spot, and its groups add up to it', () => {
  const spots = filming([prompt('a', now, 'key'), prompt('b', now - 60_000)], [], from, now);
  const stages = stageCrowds(spots);
  expect(stages.map((s) => s.id).sort()).toEqual(['arena', 'central']);
  const biggestSpot = Math.max(...hotspots(spots).map((h) => h.people));
  for (const s of stages) {
    expect(s.people).toBeGreaterThan(biggestSpot);
    expect(groups(stagePeople(spots, s.id)).reduce((n, g) => n + g.count, 0)).toBe(s.people);
  }
});

test('everyone filming falls in one area; the stage area is exactly the stage crowds', () => {
  const spots = filming([prompt('a', now, 'key'), prompt('b', now - 60_000)], [], from, now);
  const areas = spots.map(areaOf);
  const inStages = areas.filter((a) => a === 'stages').length;
  expect(inStages).toBe(stageCrowds(spots).reduce((n, s) => n + s.people, 0));
  for (const { id } of AREAS) expect(areas.filter((a) => a === id).length).toBeGreaterThan(0);
});

test('with the stages filtered out, no hotspot is in a stage crowd', () => {
  const spots = filming([prompt('a', now, 'key')], [], from, now);
  const shown = spots.filter((s) => areaOf(s) !== 'stages');
  for (const h of hotspots(shown, 5, spots.length)) {
    expect(h.share).toBeLessThan(0.2);
    expect(groups(spotPeople(shown, h)).reduce((n, g) => n + g.count, 0)).toBe(h.people);
  }
});

test('a zone counted by stand adds up to its people', () => {
  const spots = filming([prompt('a', now, 'key'), prompt('b', now - 60_000)], [], from, now);
  for (const h of hotspots(spots)) {
    const people = spotPeople(spots, h);
    const { stands, between } = byStand(people);
    expect(stands.reduce((n, s) => n + s.people, 0) + between).toBe(h.people);
    expect(stands[0]!.people).toBeGreaterThan(0);
  }
});
