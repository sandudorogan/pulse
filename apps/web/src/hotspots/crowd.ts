// Where people were when they filmed. Phones do not send a location yet, so every position here
// is simulated: a crowd answers each prompt fired in the window, spread over the site the way a
// festival crowd spreads, with a mood of its own per prompt. Real clips join that crowd. The same
// prompt always gives the same crowd, so the map holds still while it updates.
import type { Clip, PromptDetail } from '@pulse/shared';
import { inStageFront, PLACES, view, VIEW_H, VIEW_W, type Place } from './site';

export type Spot = readonly [number, number];

/** Simulated people filming for one prompt, out of the 30,000 the demo stands for. */
const CROWD_MIN = 900;
const CROWD_MAX = 1500;
/** Around a hotspot, people this close (drawing units) are counted to it. */
export const HOTSPOT_RADIUS = 46;
/** Two hotspots are never closer than this. */
const HOTSPOT_GAP = 80;

/** A repeatable random number source, seeded by a string. */
export function seeded(seed: string): () => number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return () => {
    h = (h + 0x6d2b79f5) | 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const normal = (random: () => number) => Math.sqrt(-2 * Math.log(random() || 1e-9)) * Math.cos(2 * Math.PI * random());

/** The night's mood for one prompt: each place busier or quieter. A key moment fills the stages. */
function mood(seed: string, key: boolean): number[] {
  const random = seeded(`mood:${seed}`);
  return PLACES.map((p) => p.weight * (0.45 + random() * 1.2) * (key && p.kind === 'stage' ? 1.8 : 1));
}

function someone(random: () => number, weights: number[], total: number): Spot {
  for (let tries = 0; tries < 8; tries++) {
    let pick = random() * total;
    let place: Place = PLACES[0]!;
    for (let i = 0; i < PLACES.length; i++) {
      pick -= weights[i]!;
      if (pick <= 0) {
        place = PLACES[i]!;
        break;
      }
    }
    const [cx, cy] = view(place.at);
    const x = cx + normal(random) * place.spread[0];
    const y = cy + normal(random) * place.spread[1];
    // Not in the sea or off the drawing.
    if (x > 10 && y > 10 && x < VIEW_W * 0.94 && y < VIEW_H - 10) return [x, y];
  }
  return view(PLACES[0]!.at);
}

/** Everyone filming between `from` and `to`: a simulated crowd per prompt fired, plus real clips. */
export function filming(prompts: PromptDetail[], clips: Clip[], from: number, to: number): Spot[] {
  const fired = prompts.filter((p) => p.createdAt >= from && p.createdAt <= to);
  const spots: Spot[] = [];
  const moods = new Map<string, number[]>();
  const moodOf = (id: string, key: boolean) => {
    if (!moods.has(id)) moods.set(id, mood(id, key));
    return moods.get(id)!;
  };
  const add = (random: () => number, weights: number[], count: number) => {
    const total = weights.reduce((a, b) => a + b, 0);
    for (let i = 0; i < count; i++) spots.push(someone(random, weights, total));
  };
  for (const p of fired) {
    const random = seeded(`crowd:${p.promptId}`);
    add(random, moodOf(p.promptId, p.kind === 'key'), CROWD_MIN + Math.floor(random() * (CROWD_MAX - CROWD_MIN)));
  }
  // Real clips filmed in the window, each placed by its own id. Record now clips follow no prompt.
  for (const c of clips) {
    if (c.recordedAt < from || c.recordedAt > to) continue;
    const prompt = fired.find((p) => p.promptId === c.promptId);
    add(seeded(`clip:${c.id}`), moodOf(prompt?.promptId ?? 'own', prompt?.kind === 'key'), 1);
  }
  return spots;
}

export interface Hotspot {
  at: Spot;
  people: number;
  /** Of everyone filming outside the stage fronts. */
  share: number;
  near: Place;
}

/** The busiest spots away from the stage fronts, busiest first. */
export function hotspots(spots: Spot[], max = 5): Hotspot[] {
  const open = spots.filter((s) => !inStageFront(s));
  if (!open.length) return [];
  const cell = 12;
  const cols = Math.ceil(VIEW_W / cell);
  const rows = Math.ceil(VIEW_H / cell);
  const grid = new Float32Array(cols * rows);
  for (const [x, y] of open) {
    const c = Math.floor(x / cell);
    const r = Math.floor(y / cell);
    // A small blur, so a spot is a crowd and not one lucky cell.
    for (let dr = -3; dr <= 3; dr++) {
      for (let dc = -3; dc <= 3; dc++) {
        const cc = c + dc;
        const rr = r + dr;
        if (cc < 0 || rr < 0 || cc >= cols || rr >= rows) continue;
        grid[rr * cols + cc]! += Math.exp(-(dc * dc + dr * dr) / 4.5);
      }
    }
  }
  const found: Hotspot[] = [];
  const order = [...grid.keys()].sort((a, b) => grid[b]! - grid[a]!);
  for (const i of order) {
    if (found.length >= max || grid[i]! <= 0) break;
    const at: Spot = [((i % cols) + 0.5) * cell, (Math.floor(i / cols) + 0.5) * cell];
    if (inStageFront(at) || found.some((h) => Math.hypot(h.at[0] - at[0], h.at[1] - at[1]) < HOTSPOT_GAP)) continue;
    const people = open.filter(([x, y]) => Math.hypot(x - at[0], y - at[1]) <= HOTSPOT_RADIUS).length;
    if (people < 2) continue;
    found.push({ at, people, share: people / open.length, near: nearest(at) });
  }
  return found.sort((a, b) => b.people - a.people);
}

/** The named place closest to a spot, stages left out: a sponsor cannot stand on one. */
function nearest([x, y]: Spot): Place {
  let best = PLACES[0]!;
  let distance = Infinity;
  for (const p of PLACES) {
    if (p.kind === 'stage') continue;
    const [px, py] = view(p.at);
    const d = Math.hypot(px - x, py - y);
    if (d < distance) {
      distance = d;
      best = p;
    }
  }
  return best;
}
