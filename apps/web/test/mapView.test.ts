import { expect, test } from 'bun:test';
import { clampView } from '../src/hotspots/Hotspots';
import { VIEW_H, VIEW_W } from '../src/hotspots/site';

test('zoom stays between the whole site and 4×', () => {
  expect(clampView({ scale: 0.3, x: 0, y: 0 })).toEqual({ scale: 1, x: VIEW_W / 2, y: VIEW_H / 2 });
  expect(clampView({ scale: 9, x: VIEW_W / 2, y: VIEW_H / 2 }).scale).toBe(4);
});

test('zooming on a spot near an edge keeps the map filling its frame', () => {
  const v = clampView({ scale: 2, x: 10, y: VIEW_H - 5 });
  expect(v.x).toBe(VIEW_W / 4);
  expect(v.y).toBe(VIEW_H - VIEW_H / 4);
});

test('a spot in the middle stays in the middle', () => {
  expect(clampView({ scale: 3, x: 500, y: 370 })).toEqual({ scale: 3, x: 500, y: 370 });
});
