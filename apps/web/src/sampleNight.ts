// A sample festival night for the Analytics page, which is a mock-up for the jury presentation:
// 30,000 people opted in, a timetable on two stages, prompts in batches all evening (key
// moments at the big drops) and the clips that answered them. Built around the moment the page
// opened, which is mid-set for the headliner, and it carries on for two more hours: prompts keep
// firing every few minutes and their clips arrive in the seconds after, so the page, which shows
// only what has happened by now, runs live. The same moment always gives the same night.
import type { Clip, PromptDetail, ScheduleSlot } from '@pulse/shared';
import { seeded } from './hotspots/crowd';

export interface Night {
  /** When the first set started: the start of "Tonight". */
  startsAt: number;
  people: number;
  prompts: PromptDetail[];
  clips: Clip[];
  slots: ScheduleSlot[];
}

const MIN = 60_000;
const PEOPLE = 30_000;
/** Seconds between a prompt being fired and its countdown reaching zero. */
const LEAD_MS = 15_000;

/** Sets as minutes before `now`: [start, length]. The headliner on each stage is playing now. */
const SETS: [string, string, number, number][] = [
  ['Main Stage', 'Luna Varga', 300, 55],
  ['Main Stage', 'Coastline Club', 240, 55],
  ['Main Stage', 'The Paper Lanterns', 180, 60],
  ['Main Stage', 'Velvet Static', 115, 70],
  ['Main Stage', 'Nova Drift', 40, 90],
  ['Main Stage', 'Aurora Bay', -50, 80],
  ['Secondary Stage', 'Salt Radio', 290, 45],
  ['Secondary Stage', 'Low Tide', 235, 50],
  ['Secondary Stage', 'Glass Harbour', 175, 50],
  ['Secondary Stage', 'Mira K', 120, 55],
  ['Secondary Stage', 'Night Ferry', 60, 75],
  ['Secondary Stage', 'Eastbound', -15, 75],
];

/** Prompts as minutes before `now`, the stage they were fired for, and whether it was a key moment. */
const FIRED: [number, string, boolean][] = [
  [285, 'Main Stage', false], [262, 'Secondary Stage', false], [238, 'Main Stage', false],
  [214, 'Secondary Stage', false], [190, 'Main Stage', true], [166, 'Secondary Stage', false],
  [143, 'Main Stage', false], [120, 'Main Stage', true], [97, 'Secondary Stage', false],
  [74, 'Main Stage', false], [51, 'Secondary Stage', false], [29, 'Main Stage', false],
  [9, 'Secondary Stage', false], [6, 'Main Stage', false], [2.5, 'Main Stage', true],
  // Still to come once the page is open: one every 3 to 5 minutes, a key moment every half hour.
  ...Array.from({ length: 32 }, (_, i): [number, string, boolean] => [
    -(1.5 + i * 3.7), i % 2 ? 'Secondary Stage' : 'Main Stage', i % 8 === 5,
  ]),
];
/** How long the night runs on after the page opens. */
const AFTER_MIN = 125;

export function demoNight(now: number): Night {
  const night = new Date(now - 6 * 60 * MIN).toISOString().slice(0, 10);
  const slots: ScheduleSlot[] = SETS.map(([stage, artist, ago, length], i) => ({
    id: `demo-slot-${i}`,
    night,
    stage,
    artist,
    startsAt: now - ago * MIN,
    endsAt: now - ago * MIN + length * MIN,
  }) as ScheduleSlot);

  const prompts: PromptDetail[] = [];
  const clips: Clip[] = [];
  FIRED.forEach(([ago, stage, key], n) => {
    const promptId = `demo-prompt-${n}`;
    const random = seeded(promptId);
    const createdAt = now - ago * MIN;
    const showAt = createdAt + LEAD_MS;
    // Batches, so nobody's phone goes off for everyone at once; a key moment reaches more people.
    const sent = Math.round(key ? 6000 + random() * 2000 : 2200 + random() * 800);
    const answered = Math.round(sent * (key ? 0.38 + random() * 0.08 : 0.28 + random() * 0.1));
    let late = 0, kept = 0, rejected = 0;
    for (let i = 0; i < answered; i++) {
      const isLate = random() < 0.1;
      const delay = isLate ? 10_000 + random() * 80_000 : random() * 10_000;
      const roll = random();
      const status = roll < 0.18 ? 'rejected' : roll < 0.45 ? 'kept' : roll < 0.55 ? 'review' : 'uploaded';
      if (isLate) late++;
      if (status === 'kept') kept++;
      if (status === 'rejected') rejected++;
      clips.push(clip(`${promptId}-${i}`, promptId, `demo-phone-${n}-${i}`, showAt + delay, status, isLate, random));
    }
    prompts.push({
      promptId,
      kind: key ? 'key' : 'random',
      label: stage,
      createdAt,
      showAt,
      expiresAt: showAt + 10 * MIN,
      deliveries: [],
      counts: {
        sent,
        receivedBeforeShowAt: Math.round(sent * (0.95 + random() * 0.04)),
        late,
        clips: answered,
        kept,
        rejected,
      },
    } as unknown as PromptDetail);
  });

  // Filmed with Record now, without a prompt: through the night, more at the key moments.
  const random = seeded('demo-own');
  const start = now - 300 * MIN;
  const peaks = FIRED.filter(([, , key]) => key).map(([ago]) => now - ago * MIN);
  const end = now + AFTER_MIN * MIN;
  for (let i = 0; i < 2000; i++) {
    const at = random() < 0.35
      ? peaks[Math.floor(random() * peaks.length)]! + (random() - 0.3) * 12 * MIN
      : start + random() * (end - start);
    const roll = random();
    clips.push(clip(`demo-own-${i}`, '', `demo-own-phone-${i}`, at, roll < 0.2 ? 'rejected' : 'uploaded', false, random));
  }

  // Newest first, as the server sends prompts; clips oldest first.
  prompts.sort((a, b) => b.createdAt - a.createdAt);
  clips.sort((a, b) => a.recordedAt - b.recordedAt);
  return { startsAt: Math.min(...slots.map((s) => s.startsAt)), people: PEOPLE, prompts, clips, slots };
}

function clip(id: string, promptId: string, deviceId: string, recordedAt: number, status: Clip['status'], late: boolean, random: () => number): Clip {
  return {
    id, promptId, deviceId, recordedAt, late, status,
    durationMs: Math.round(5000 + random() * 5000),
    fileUrl: '', thumbUrl: null, rejectReasons: [], brightness: null, description: null, tags: [],
    uploadedAt: recordedAt + 60_000,
  };
}
