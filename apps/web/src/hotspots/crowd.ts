// Where people were when they filmed. Phones do not send a location yet, so every position here
// is simulated: a crowd answers each prompt fired in the window (as big as its clips, or bigger),
// spread over the site the way a festival crowd spreads, with a mood of its own per prompt.
// Clips filmed with Record now join it. The same
// prompt always gives the same crowd, so the map holds still while it updates.
import type { Clip, PromptDetail } from '@pulse/shared';
import { inside, nearFront, nearStageFront, PLACES, STAGE_FRONTS, STANDS, view, VIEW_H, VIEW_W, type Place, type Stand } from './site';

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

/** People spread wider than the place they are drawn to: queues, groups, the edges of a crowd. */
const LOOSE = 1.4;
/** The share of people on their way somewhere: between two places, along the walks. */
const WALKING = 0.18;
/** The share of a stage's crowd standing around the stage front rather than in it. */
const STAGE_SPILL = 0.12;
/** How far from a stage front a sponsor spot must be: nearer is still the stage crowd. */
const STAGE_CLEAR = 30;

function someone(random: () => number, weights: number[], total: number): Spot {
  const pickPlace = (): Place => {
    let pick = random() * total;
    for (let i = 0; i < PLACES.length; i++) {
      pick -= weights[i]!;
      if (pick <= 0) return PLACES[i]!;
    }
    return PLACES[0]!;
  };
  for (let tries = 0; tries < 8; tries++) {
    const place = pickPlace();
    const [cx, cy] = view(place.at);
    let x: number;
    let y: number;
    const front = place.kind === 'stage' ? STAGE_FRONTS.find((f) => f.stage === place.id) : undefined;
    if (front && random() > STAGE_SPILL) {
      // The stage crowd stands in front of its stage, filling the stage front.
      const pts = front.area.map(view);
      const xs = pts.map((p) => p[0]);
      const ys = pts.map((p) => p[1]);
      const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
      // A soft crowd, densest in the middle near the stage (the bottom of the arena front, the
      // top of the central one), thinning out towards the edges of the front.
      const nearStage = place.id === 'arena' ? 0.68 : 0.32;
      for (let again = 0; again < 6; again++) {
        x = (x0 + x1) / 2 + normal(random) * (x1 - x0) * 0.26;
        y = y0 + (nearStage + normal(random) * 0.24) * (y1 - y0);
        if (inside([x, y], front.area)) return [x, y];
      }
      continue;
    }
    if (random() < WALKING) {
      const [ox, oy] = view(pickPlace().at);
      const t = random();
      x = cx + (ox - cx) * t + normal(random) * 14;
      y = cy + (oy - cy) * t + normal(random) * 14;
    } else {
      x = cx + normal(random) * place.spread[0] * LOOSE;
      y = cy + normal(random) * place.spread[1] * LOOSE;
    }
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
  // Each prompt: as many people as its clips, or a simulated crowd when only a few phones answered.
  const answers = new Map<string, number>();
  for (const c of clips) if (c.promptId) answers.set(c.promptId, (answers.get(c.promptId) ?? 0) + 1);
  for (const p of fired) {
    const random = seeded(`crowd:${p.promptId}`);
    const crowd = CROWD_MIN + Math.floor(random() * (CROWD_MAX - CROWD_MIN));
    const answered = answers.get(p.promptId) ?? 0;
    add(random, moodOf(p.promptId, p.kind === 'key'), Math.max(crowd, answered));
  }
  // Clips filmed in the window with Record now, outside any prompt, each placed by its own id.
  for (const c of clips) {
    if (c.promptId || c.recordedAt < from || c.recordedAt > to) continue;
    add(seeded(`clip:${c.id}`), moodOf('own', false), 1);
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
/** `total`: who a spot's share is out of; everyone given, stages left out, unless said. */
export function hotspots(spots: Spot[], max = 5, total?: number): Hotspot[] {
  const open = spots.filter((s) => !nearStageFront(s, STAGE_MARGIN));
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
    if (nearStageFront(at, STAGE_CLEAR) || found.some((h) => Math.hypot(h.at[0] - at[0], h.at[1] - at[1]) < HOTSPOT_GAP)) continue;
    const people = open.filter(([x, y]) => Math.hypot(x - at[0], y - at[1]) <= HOTSPOT_RADIUS).length;
    if (people < 2) continue;
    found.push({ at, people, share: people / (total ?? open.length), near: nearest(at) });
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

export interface Group {
  /** Middle of the group, rounded: positions are rough, not anyone's exact place. */
  at: Spot;
  count: number;
}
/** How close people stand to count as one group when a hotspot is opened, in drawing units. */
export const GROUP_SIZE = 26;
/** The same for a stage crowd, which is bigger and packed tighter. */
export const STAGE_GROUP_SIZE = 42;

/** How close to its front someone stands to count in a stage's crowd, in drawing units. */
export const STAGE_MARGIN = 8;

/** The people a sponsor spot counted: around it, not in a stage crowd. */
export const spotPeople = (spots: Spot[], spot: Hotspot): Spot[] =>
  spots.filter((s) => !nearStageFront(s, STAGE_MARGIN) && Math.hypot(s[0] - spot.at[0], s[1] - spot.at[1]) <= HOTSPOT_RADIUS);

export interface StageCrowd {
  id: string;
  name: string;
  /** The middle of its stage front. */
  at: Spot;
  people: number;
  /** Out of everyone filming. */
  share: number;
}

/** The people filming in a stage's crowd: in its stage front or right at its edge. */
export const stagePeople = (spots: Spot[], id: string): Spot[] => {
  const front = STAGE_FRONTS.find((f) => f.stage === id);
  return front ? spots.filter((s) => nearFront(s, front.area, STAGE_MARGIN)) : [];
};

/** Each stage's crowd, biggest first. */
export function stageCrowds(spots: Spot[]): StageCrowd[] {
  return STAGE_FRONTS.map((f) => {
    const pts = f.area.map(view);
    const people = stagePeople(spots, f.stage).length;
    return {
      id: f.stage,
      name: PLACES.find((p) => p.id === f.stage)?.name ?? f.stage,
      at: [pts.reduce((n, p) => n + p[0], 0) / pts.length, pts.reduce((n, p) => n + p[1], 0) / pts.length] as Spot,
      people,
      share: spots.length ? people / spots.length : 0,
    };
  }).sort((a, b) => b.people - a.people);
}

/**
 * People in small groups of about GROUP_SIZE across, biggest first, so an opened spot or stage
 * shows where its people stand. The counts add up to the number of people given.
 */
export function groups(people: Spot[], size = GROUP_SIZE): Group[] {
  const cells = new Map<string, { x: number; y: number; count: number }>();
  for (const s of people) {
    const id = `${Math.floor(s[0] / size)}:${Math.floor(s[1] / size)}`;
    const cell = cells.get(id) ?? { x: 0, y: 0, count: 0 };
    cell.x += s[0];
    cell.y += s[1];
    cell.count++;
    cells.set(id, cell);
  }
  return [...cells.values()]
    .map((c) => ({ at: [Math.round(c.x / c.count), Math.round(c.y / c.count)] as Spot, count: c.count }))
    .sort((a, b) => b.count - a.count);
}

/** The kinds of area people film in, for the map's filters. */
export const AREAS = [
  { id: 'stages', label: 'Stages' },
  { id: 'food', label: 'Food & bars' },
  { id: 'fun', label: 'Rides & fun' },
  { id: 'sponsors', label: 'Sponsor booths' },
  { id: 'beach', label: 'Beach' },
  { id: 'edges', label: 'Camping & gates' },
  { id: 'walks', label: 'On the move' },
] as const;
export type AreaId = (typeof AREAS)[number]['id'];

const AREA_OF_KIND: Record<Place['kind'], AreaId> = {
  stage: 'stages', food: 'food', bar: 'food', fun: 'fun', park: 'fun',
  sponsor: 'sponsors', beach: 'beach', camping: 'edges', entrance: 'edges',
};

/**
 * The area someone is filming in: a stage crowd, else the nearest place if they are within its
 * crowd, else on the move between places.
 */
export function areaOf(s: Spot): AreaId {
  if (nearStageFront(s, STAGE_MARGIN)) return 'stages';
  let best: Place | null = null;
  let closest = Infinity;
  for (const p of PLACES) {
    if (p.kind === 'stage') continue;
    const [px, py] = view(p.at);
    // Measured in the place's own spread, so a wide beach reaches further than a small booth.
    const d = Math.hypot((s[0] - px) / (p.spread[0] * LOOSE), (s[1] - py) / (p.spread[1] * LOOSE));
    if (d < closest) {
      closest = d;
      best = p;
    }
  }
  return best && closest <= 2 ? AREA_OF_KIND[best.kind] : 'walks';
}

/** How far from a stand someone can be and still count for it, in drawing units. */
export const STAND_REACH = 34;

export interface StandCount {
  stand: Stand;
  at: Spot;
  people: number;
}

/**
 * The people given, each counted for the nearest stand within reach. With `between`, those near
 * no stand, so the stands' counts and `between` add up to everyone given.
 */
export function byStand(people: Spot[]): { stands: StandCount[]; between: number } {
  const places = STANDS.map((stand) => ({ stand, at: view(stand.at) as Spot, people: 0 }));
  let between = 0;
  for (const s of people) {
    let best: StandCount | null = null;
    let closest = STAND_REACH;
    for (const p of places) {
      const d = Math.hypot(s[0] - p.at[0], s[1] - p.at[1]);
      if (d <= closest) {
        closest = d;
        best = p;
      }
    }
    if (best) best.people++;
    else between++;
  }
  return { stands: places.sort((a, b) => b.people - a.people), between };
}
