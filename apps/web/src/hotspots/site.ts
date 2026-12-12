// The NIBIRU site in Costinești, simplified for the sponsor team. Positions were traced by hand
// from the official 2026 map (nibiru.net/harta) as fractions of that picture, then drawn here
// in the app's own style: no artwork of NIBIRU's is copied.

/** A point as a fraction of the official map: x from its left edge, y from its top. */
export type Pt = readonly [number, number];

/** The part of the official map shown: the festival grounds, camping and the beach. */
const CROP = { x: 0.37, y: 0.08, w: 0.62, h: 0.87 };
/** The official map is 3840 × 2016; the drawing keeps its proportions. */
export const VIEW_W = 1000;
export const VIEW_H = Math.round((VIEW_W * CROP.h * 2016) / (CROP.w * 3840));

/** A map fraction to drawing units. */
export const view = ([x, y]: Pt): [number, number] => [
  ((x - CROP.x) / CROP.w) * VIEW_W,
  ((y - CROP.y) / CROP.h) * VIEW_H,
];

export const path = (points: Pt[]) => `M${points.map((p) => view(p).map((n) => n.toFixed(1)).join(' ')).join(' L')} Z`;

export type PlaceKind = 'stage' | 'bar' | 'food' | 'fun' | 'sponsor' | 'beach' | 'camping' | 'entrance' | 'park';

export interface Place {
  id: string;
  name: string;
  kind: PlaceKind;
  at: Pt;
  /** How many of the people filming are found here on an ordinary prompt, before the night's mood. */
  weight: number;
  /** How far they spread around it, in drawing units across and down. */
  spread: readonly [number, number];
}

export const PLACES: Place[] = [
  { id: 'arena', name: 'Nibiru Arena', kind: 'stage', at: [0.665, 0.765], weight: 0.24, spread: [42, 36] },
  { id: 'central', name: 'Central Stage', kind: 'stage', at: [0.805, 0.37], weight: 0.11, spread: [30, 30] },
  { id: 'food', name: 'Food corner', kind: 'food', at: [0.64, 0.39], weight: 0.12, spread: [55, 30] },
  { id: 'beer', name: 'Berăria by Ursus', kind: 'bar', at: [0.462, 0.36], weight: 0.09, spread: [26, 24] },
  { id: 'fun', name: 'Amusement park', kind: 'fun', at: [0.569, 0.271], weight: 0.06, spread: [32, 22] },
  { id: 'planets', name: 'Planet Museum', kind: 'fun', at: [0.56, 0.64], weight: 0.05, spread: [40, 48] },
  { id: 'wheel', name: 'Ferris wheel', kind: 'fun', at: [0.462, 0.848], weight: 0.05, spread: [20, 20] },
  { id: 'park', name: 'Central park', kind: 'park', at: [0.67, 0.54], weight: 0.04, spread: [46, 40] },
  { id: 'hype', name: 'Hype Play', kind: 'fun', at: [0.775, 0.72], weight: 0.05, spread: [24, 24] },
  { id: 'space', name: 'Space Theatre', kind: 'fun', at: [0.741, 0.532], weight: 0.03, spread: [16, 16] },
  { id: 'fool', name: 'The Fool comedy', kind: 'fun', at: [0.761, 0.643], weight: 0.03, spread: [16, 16] },
  { id: 'zipline', name: 'Lidl zipline', kind: 'sponsor', at: [0.614, 0.575], weight: 0.03, spread: [16, 16] },
  { id: 'reptile', name: 'Reptile expo', kind: 'fun', at: [0.514, 0.542], weight: 0.02, spread: [14, 14] },
  { id: 'lidl', name: 'Lidl booth', kind: 'sponsor', at: [0.877, 0.405], weight: 0.03, spread: [14, 14] },
  { id: 'beachN', name: 'Beach, north', kind: 'beach', at: [0.925, 0.33], weight: 0.04, spread: [12, 110] },
  { id: 'beachS', name: 'Beach, south', kind: 'beach', at: [0.922, 0.7], weight: 0.04, spread: [12, 110] },
  { id: 'camping', name: 'Camping', kind: 'camping', at: [0.6, 0.14], weight: 0.03, spread: [170, 26] },
  { id: 'gateW', name: 'Main entrance', kind: 'entrance', at: [0.41, 0.215], weight: 0.025, spread: [14, 14] },
  { id: 'gateE', name: 'Beach entrance', kind: 'entrance', at: [0.845, 0.865], weight: 0.025, spread: [14, 14] },
];

/** In front of the stages: the crowd is there for the show, so it is no place for a sponsor. */
export const STAGE_FRONTS: { stage: string; area: Pt[] }[] = [
  { stage: 'arena', area: [[0.61, 0.7], [0.722, 0.7], [0.708, 0.832], [0.622, 0.832]] },
  { stage: 'central', area: [[0.772, 0.334], [0.852, 0.334], [0.838, 0.418], [0.762, 0.41]] },
];

/** The ground, roads and buildings of the drawing. */
export const SITE = {
  sea: [[0.952, 0], [1, 0], [1, 1], [0.946, 1], [0.95, 0.8], [0.944, 0.6], [0.953, 0.4], [0.947, 0.2]] as Pt[],
  beach: [[0.9, 0], [0.952, 0], [0.947, 0.2], [0.953, 0.4], [0.944, 0.6], [0.95, 0.8], [0.946, 1], [0.895, 1]] as Pt[],
  grounds: [
    [0.395, 0.195], [0.62, 0.2], [0.8, 0.225], [0.88, 0.27], [0.886, 0.89], [0.62, 0.9], [0.44, 0.905], [0.392, 0.82], [0.39, 0.3],
  ] as Pt[],
  camping: [[0.455, 0.095], [0.75, 0.095], [0.75, 0.185], [0.455, 0.185]] as Pt[],
  /** Lawns: the planet park in the west and the round central park. */
  lawns: [
    [[0.405, 0.44], [0.6, 0.47], [0.6, 0.78], [0.56, 0.885], [0.41, 0.885]] as Pt[],
  ],
  parkCentre: [0.67, 0.54] as Pt,
  /** Walking routes: the boulevard from the main gate, the promenade to the beach gate, the inner walk. */
  walks: [
    [[0.41, 0.215], [0.55, 0.225], [0.7, 0.24], [0.8, 0.265], [0.862, 0.3]],
    [[0.862, 0.3], [0.866, 0.5], [0.866, 0.7], [0.845, 0.865]],
    [[0.46, 0.38], [0.53, 0.46], [0.61, 0.56], [0.64, 0.66], [0.66, 0.7]],
    [[0.6, 0.3], [0.64, 0.45], [0.67, 0.54], [0.74, 0.62], [0.78, 0.7]],
  ] as Pt[][],
  /** Str. Emil Costinescu by the beach and Str. Henri Coandă along the south side. */
  roads: [
    [[0.889, 0.0], [0.892, 1]],
    [[0.37, 0.93], [0.95, 0.925]],
  ] as Pt[][],
  railway: [[0.378, 0], [0.378, 1]] as Pt[],
  stages: [
    { id: 'arena', area: [[0.625, 0.835], [0.705, 0.835], [0.705, 0.866], [0.625, 0.866]] as Pt[] },
    { id: 'central', area: [[0.795, 0.298], [0.862, 0.31], [0.857, 0.333], [0.79, 0.321]] as Pt[] },
  ],
  buildings: [
    [[0.74, 0.755], [0.795, 0.755], [0.795, 0.805], [0.74, 0.805]],
    [[0.445, 0.335], [0.48, 0.335], [0.48, 0.385], [0.445, 0.385]],
    [[0.866, 0.385], [0.888, 0.385], [0.888, 0.425], [0.866, 0.425]],
    [[0.73, 0.52], [0.752, 0.52], [0.752, 0.545], [0.73, 0.545]],
    [[0.75, 0.63], [0.772, 0.63], [0.772, 0.655], [0.75, 0.655]],
    [[0.5, 0.53], [0.528, 0.53], [0.528, 0.555], [0.5, 0.555]],
  ] as Pt[][],
  /** The planets of the museum and the Ferris wheel, as circles: centre and radius in drawing units. */
  rounds: [
    { at: [0.53, 0.6] as Pt, r: 13 }, { at: [0.575, 0.6] as Pt, r: 10 }, { at: [0.52, 0.68] as Pt, r: 16 },
    { at: [0.565, 0.69] as Pt, r: 11 }, { at: [0.5, 0.75] as Pt, r: 9 }, { at: [0.545, 0.76] as Pt, r: 12 },
    { at: [0.462, 0.848] as Pt, r: 15 },
  ],
};

/** Is the point (in drawing units) inside the polygon (map fractions)? */
export function inside([x, y]: readonly [number, number], polygon: Pt[]): boolean {
  const pts = polygon.map(view);
  let hit = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i]!;
    const [xj, yj] = pts[j]!;
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
}

export const inStageFront = (p: readonly [number, number]) => STAGE_FRONTS.some((f) => inside(p, f.area));

/** Inside a stage front, or within `margin` drawing units of its edge: still the stage crowd. */
export function nearStageFront(p: readonly [number, number], margin: number): boolean {
  return STAGE_FRONTS.some((f) => nearFront(p, f.area, margin));
}

/** Inside this stage front, or within `margin` drawing units of its edge. */
export function nearFront(p: readonly [number, number], area: Pt[], margin: number): boolean {
  if (inside(p, area)) return true;
  const pts = area.map(view);
  return pts.some((a, i) => toSegment(p, a, pts[(i + 1) % pts.length]!) <= margin);
}

function toSegment([x, y]: readonly [number, number], [ax, ay]: Pt, [bx, by]: Pt): number {
  const dx = bx - ax;
  const dy = by - ay;
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(x - (ax + t * dx), y - (ay + t * dy));
}

export interface Stand {
  id: string;
  name: string;
  /** Who has the stand; null when it is still free for a sponsor. */
  sponsor: string | null;
  at: Pt;
}

/**
 * Sponsor stands and other spots a brand could take: the named ones as on the official map,
 * the rest placed where a stand would go. The next level down from a zone on the hotspot map.
 */
export const STANDS: Stand[] = [
  { id: 'ursus-garden', name: 'Beer garden', sponsor: 'Ursus', at: [0.458, 0.345] },
  { id: 'ursus-terrace', name: 'Bar terrace', sponsor: 'Ursus', at: [0.476, 0.378] },
  { id: 'razna', name: 'Coaste afro', sponsor: 'Razna', at: [0.626, 0.402] },
  { id: 'burger', name: 'Burger truck', sponsor: null, at: [0.652, 0.378] },
  { id: 'water-food', name: 'Water point', sponsor: null, at: [0.648, 0.414] },
  { id: 'prizes', name: 'Prize games', sponsor: null, at: [0.56, 0.262] },
  { id: 'candy', name: 'Candy floss', sponsor: null, at: [0.582, 0.282] },
  { id: 'museum-shop', name: 'Planet Museum shop', sponsor: null, at: [0.556, 0.622] },
  { id: 'wheel-queue', name: 'Ferris wheel queue', sponsor: null, at: [0.472, 0.834] },
  { id: 'photo', name: 'Photo booth', sponsor: null, at: [0.452, 0.862] },
  { id: 'hammocks', name: 'Chill-out hammocks', sponsor: null, at: [0.664, 0.528] },
  { id: 'charging', name: 'Phone charging', sponsor: null, at: [0.682, 0.556] },
  { id: 'hype', name: 'Hype Play games', sponsor: 'Hype Play', at: [0.775, 0.708] },
  { id: 'space-bar', name: 'Space Theatre bar', sponsor: null, at: [0.742, 0.515] },
  { id: 'fool', name: 'Comedy tent bar', sponsor: null, at: [0.762, 0.628] },
  { id: 'tattoo', name: 'Tattoo corner', sponsor: 'Soundwaves', at: [0.728, 0.6] },
  { id: 'zipline', name: 'Zipline', sponsor: 'Lidl', at: [0.614, 0.575] },
  { id: 'reptile', name: 'Reptile expo', sponsor: null, at: [0.514, 0.542] },
  { id: 'lidl-booth', name: 'Lidl booth', sponsor: 'Lidl', at: [0.877, 0.4] },
  { id: 'padel', name: 'Padel court', sponsor: 'Lidl', at: [0.868, 0.432] },
  { id: 'beach-bar-n', name: 'Beach bar north', sponsor: null, at: [0.92, 0.3] },
  { id: 'sunset', name: 'Sunset deck', sponsor: null, at: [0.926, 0.38] },
  { id: 'beach-bar-s', name: 'Beach bar south', sponsor: null, at: [0.92, 0.66] },
  { id: 'basketball', name: 'Basketball court', sponsor: 'BT', at: [0.916, 0.74] },
  { id: 'showers', name: 'Camping showers', sponsor: null, at: [0.55, 0.14] },
  { id: 'camp-shop', name: 'Camping shop', sponsor: null, at: [0.65, 0.14] },
  { id: 'wristbands', name: 'Wristband desk', sponsor: null, at: [0.41, 0.205] },
  { id: 'topup', name: 'Cashless top-up', sponsor: null, at: [0.428, 0.228] },
  { id: 'beach-gate', name: 'Beach gate', sponsor: null, at: [0.845, 0.855] },
  { id: 'merch', name: 'Merch tent', sponsor: null, at: [0.7, 0.45] },
  { id: 'info', name: 'Info point', sponsor: null, at: [0.6, 0.47] },
  { id: 'arena-bar', name: 'Arena bar', sponsor: null, at: [0.596, 0.765] },
  { id: 'arena-merch', name: 'Arena merch', sponsor: null, at: [0.737, 0.765] },
  { id: 'central-bar', name: 'Central Stage bar', sponsor: null, at: [0.752, 0.37] },
];
