import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type {
  ActivePromptResponse, Clip, PromptDetail, ScheduleImportResponse, ScheduleSlot, Segment,
} from '@pulse/shared';
import { parseProgram, savedSlot } from '../../master/src/lib/program';
import { startServer, type RunningServer } from '../src/server';

const KEY = 'test-key';
const dir = mkdtempSync(join(tmpdir(), 'pulse-media-'));
let server: RunningServer;
let video: Blob;
let prompt: PromptDetail;

const url = (path: string) => `http://localhost:${server.port}${path}`;
const headers = { 'x-pulse-key': KEY };
const get = async <T>(path: string) => (await (await fetch(url(`/api${path}`), { headers })).json()) as T;
async function send(path: string, body: unknown, method = 'POST') {
  return fetch(url(`/api${path}`), {
    method,
    headers: { ...headers, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}
function upload(path: string, fields: Record<string, string | number>, file: Blob = video) {
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) form.append(k, String(v));
  form.append('file', file, 'take.mov');
  return fetch(url(`/api${path}`), { method: 'POST', headers, body: form });
}

beforeAll(async () => {
  const path = join(dir, 'source.mov');
  const made = Bun.spawnSync([
    'ffmpeg', '-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=size=320x180:rate=30:duration=2',
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', path,
  ]);
  if (made.exitCode !== 0) throw new Error('ffmpeg is needed for these tests');
  video = new Blob([await Bun.file(path).arrayBuffer()]);
  server = startServer({ port: 0, key: KEY, dbPath: ':memory:', dataDir: join(dir, 'data'), webDir: null });
  await send('/devices', { id: 'a', platform: 'android', role: 'attendee', name: 'a', clockOffsetMs: 0 });
  await send('/devices/a/join', {});
  await send('/devices', { id: 'm', platform: 'ios', role: 'master', name: 'm', clockOffsetMs: 0 });
  prompt = (await (await send('/prompts', { kind: 'key', label: 'Main' })).json()) as PromptDetail;
});
afterAll(async () => {
  await server.stop();
  rmSync(dir, { recursive: true, force: true });
});

const clip = (over: Record<string, string | number> = {}) => ({
  id: 'clip-1', promptId: prompt.promptId, deviceId: 'a', recordedAt: prompt.showAt + 2000, durationMs: 2000, ...over,
});

describe('clips', () => {
  test('stores an upload once, with a thumbnail, and marks the phone as filmed', async () => {
    const first = await upload('/clips', clip());
    expect(first.status).toBe(201);
    const stored = (await first.json()) as Clip;
    expect(stored).toMatchObject({ id: 'clip-1', status: 'uploaded', late: false, thumbUrl: '/files/thumbs/clip-1.jpg' });
    expect((await upload('/clips', clip())).status).toBe(200);
    expect(await get<Clip[]>('/clips')).toHaveLength(1);
    expect((await get<ActivePromptResponse>('/prompts/active?deviceId=a')).filmed).toBe(true);
    expect((await get<PromptDetail>(`/prompts/${prompt.promptId}`)).counts.clips).toBe(1);
  });

  test('marks a late clip, filters, and lets the editor keep or reject', async () => {
    await upload('/clips', clip({ id: 'clip-2', recordedAt: prompt.showAt + 11_000 }));
    expect((await get<Clip[]>('/clips?late=true')).map((c) => c.id)).toEqual(['clip-2']);
    expect((await send('/clips/clip-2', { status: 'rejected' }, 'PATCH')).status).toBe(200);
    expect((await get<Clip[]>('/clips?status=rejected')).map((c) => c.id)).toEqual(['clip-2']);
    expect((await get<Clip[]>(`/clips?from=${prompt.showAt}&to=${prompt.showAt + 5000}`)).map((c) => c.id)).toEqual(['clip-1']);
    expect((await get<PromptDetail>(`/prompts/${prompt.promptId}`)).counts).toMatchObject({ late: 1, rejected: 1 });
  });

  test('takes a clip filmed without a prompt, never late', async () => {
    const res = await upload('/clips', clip({ id: 'free-1', promptId: '', recordedAt: prompt.showAt + 60_000 }));
    expect(res.status).toBe(201);
    expect((await res.json()) as Clip).toMatchObject({ promptId: '', late: false });
    expect((await upload('/clips', clip({ id: 'free-2', promptId: '', deviceId: 'nobody' }))).status).toBe(404);
  });

  test('refuses an id that is a path, an unknown prompt and an empty file', async () => {
    expect((await upload('/clips', clip({ id: '../../pulse' }))).status).toBe(400);
    expect((await upload('/clips', clip({ id: 'x', promptId: 'nope' }))).status).toBe(404);
    expect((await upload('/clips', clip({ id: 'x' }), new Blob([]))).status).toBe(400);
  });

  test('serves the file only with the key, in ranges when asked', async () => {
    const path = '/files/clips/clip-1.mp4';
    expect((await fetch(url(path))).status).toBe(401);
    expect((await fetch(url(path), { headers: { cookie: `pulse_key=${KEY}` } })).status).toBe(200);
    const part = await fetch(url(path), { headers: { ...headers, range: 'bytes=0-9' } });
    expect(part.status).toBe(206);
    expect((await part.arrayBuffer()).byteLength).toBe(10);
    expect((await fetch(url('/files/raw/anything.mp4'), { headers })).status).toBe(404);
    expect((await fetch(url('/files/clips/..%2F..%2Fsource.mov'), { headers })).status).toBe(404);
  });

  test('a cookie alone cannot change anything', async () => {
    const res = await fetch(url('/api/clips/clip-1'), {
      method: 'PATCH',
      headers: { cookie: `pulse_key=${KEY}`, 'content-type': 'application/json' },
      body: JSON.stringify({ status: 'rejected' }),
    });
    expect(res.status).toBe(401);
  });
});

describe('master feed', () => {
  const segment = (seq: number, deviceId = 'm') => ({
    deviceId, seq, startedAt: Date.UTC(2026, 11, 12, 20, 0, seq * 6), durationMs: 2000,
  });

  test('remuxes segments and lists them in a playlist by start time', async () => {
    expect((await upload('/segments', { ...segment(2), durationMs: 2250 })).status).toBe(201);
    expect((await upload('/segments', segment(1))).status).toBe(201);
    expect((await upload('/segments', segment(1))).status).toBe(200);
    const list = await get<Segment[]>('/segments');
    expect(list.map((s) => s.seq)).toEqual([1, 2]);

    expect(list[1]!.durationMs).toBe(2000);
    const playlist = await (await fetch(url('/api/master/live.m3u8'), { headers })).text();
    expect(playlist).toContain('#EXT-X-PROGRAM-DATE-TIME:2026-12-12T20:00:06.000Z');
    expect(playlist).toContain('#EXT-X-PROGRAM-DATE-TIME:2026-12-12T20:00:12.000Z\n#EXTINF:2.000,');
    expect(playlist.indexOf(list[0]!.fileUrl)).toBeLessThan(playlist.indexOf(list[1]!.fileUrl));
    const ts = new Uint8Array(await (await fetch(url(list[0]!.fileUrl), { headers })).arrayBuffer());
    expect(ts[0]).toBe(0x47); // MPEG-TS sync byte
  });

  test('lists a long recording as pieces the player fetches one at a time', async () => {
    const path = join(dir, 'long.mov');
    Bun.spawnSync([
      'ffmpeg', '-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=size=160x90:rate=30:duration=20',
      '-c:v', 'libx264', '-g', '30', '-pix_fmt', 'yuv420p', path,
    ]);
    expect((await upload('/segments', segment(10), Bun.file(path))).status).toBe(201);
    const long = (await get<Segment[]>('/segments')).find((s) => s.seq === 10)!;

    const playlist = await (await fetch(url('/api/master/live.m3u8'), { headers })).text();
    const block = playlist.slice(playlist.indexOf(`#EXT-X-PROGRAM-DATE-TIME:${new Date(long.startedAt).toISOString()}`));
    const pieces = [...block.matchAll(/#EXTINF:([\d.]+),\n#EXT-X-BYTERANGE:(\d+)@(\d+)\n(\S+)/g)];
    expect(pieces.length).toBeGreaterThanOrEqual(3);
    expect(pieces.every((p) => p[4] === long.fileUrl)).toBe(true);
    const seconds = pieces.reduce((sum, p) => sum + Number(p[1]), 0);
    expect(Math.abs(seconds - long.durationMs / 1000)).toBeLessThan(0.01);
    expect(playlist).toMatch(/#EXT-X-TARGETDURATION:7\n/);

    const [, , length, offset] = pieces[1]!;
    const part = await fetch(url(long.fileUrl), {
      headers: { ...headers, range: `bytes=${offset}-${Number(offset) + Number(length) - 1}` },
    });
    expect(part.status).toBe(206);
    expect(new Uint8Array(await part.arrayBuffer())[0]).toBe(0x47);
  });

  test('accepts only a master phone and a readable video', async () => {
    expect((await upload('/segments', segment(3, 'a'))).status).toBe(403);
    expect((await upload('/segments', segment(4), new Blob(['not a video']))).status).toBe(422);
    expect(await get<Segment[]>('/segments')).toHaveLength(3);
  });
});

describe('schedule import', () => {
  const slot = (artist: string, startsAt: string, endsAt: string) =>
    ({ stage: 'Main Stage', artist, startsAt, endsAt, endGuessed: false });
  const importNight = async (slots: unknown[]) =>
    (await (await send('/schedule/import', { night: '2026-12-12', slots })).json()) as ScheduleImportResponse;

  test('turns Bucharest clock times into server time, past midnight included', async () => {
    const answer = await importNight([
      slot('Headliner', '21:30', '23:00'),
      slot('Closer', '01:00', '02:30'),
      slot('Backwards', '22:00', '21:00'),
      { stage: '', artist: 'x', startsAt: '20:00', endsAt: '21:00', endGuessed: false },
      slot('Bad time', '9pm', '23:00'),
    ]);
    expect(answer.stored).toBe(2);
    expect(answer.rejected.map((r) => r.index)).toEqual([2, 3, 4]);
    const stored = await get<ScheduleSlot[]>('/schedule?night=2026-12-12');
    expect(stored.map((s) => new Date(s.startsAt).toISOString())).toEqual([
      '2026-12-12T19:30:00.000Z',
      '2026-12-12T23:00:00.000Z',
    ]);
  });

  test('imports both tracks of a two-day program, including markers and an open end', async () => {
    const event = (artist: string, startDay: number, startsAt: string, endDay: number | null, endsAt: string | null) =>
      ({ stage: 'Official programme', artist, startDay, startsAt, endDay, endsAt, kind: 'interval' as const });
    const marker = (artist: string, day: number, time: string) =>
      ({ ...event(artist, day, time, null, null), stage: 'Pulse team', kind: 'milestone' as const });
    const slots = parseProgram({ slots: [
      event('Check-in', 0, '08:00', null, null),
      event('Open', 0, '09:30', null, null),
      event('Build, non-stop', 0, '10:00', 1, '10:00'),
      event('Finalists named', 1, '10:00', 1, '11:00'),
      { ...event('Demos', 1, '11:00', null, null), kind: 'open' },
      marker('Master app track', 0, '12:00'),
      marker('Gate: 3 phones hit zero', 0, '18:00'),
      marker('Freeze', 1, '08:00'),
      marker('Hand-in', 1, '10:00'),
    ] });
    expect(slots.filter(s => s.endGuessed).map(s => s.endsAt)).toEqual(['09:30', '10:00']);
    expect(await importNight(slots)).toEqual({ stored: 9, rejected: [] });
    const stored = await get<ScheduleSlot[]>('/schedule');
    expect(stored.map(savedSlot)).toEqual(slots);
    const times = (name: string) => {
      const row = stored.find(s => s.artist === name)!;
      return [row.startsAt, row.endsAt].map(t => new Date(t).toISOString().slice(5, 16));
    };
    expect(times('Check-in')).toEqual(['12-12T06:00', '12-12T07:30']);
    expect(times('Build, non-stop')).toEqual(['12-12T08:00', '12-13T08:00']);
    expect(times('Freeze')).toEqual(['12-13T06:00', '12-13T06:00']);
    expect(times('Demos')).toEqual(['12-13T09:00', '12-13T09:00']);
  });

  test('replaces the night, but not with nothing', async () => {
    await importNight([slot('New', '20:00', '21:00')]);
    expect((await get<ScheduleSlot[]>('/schedule')).map((s) => s.artist)).toEqual(['New']);
    await importNight([slot('Broken', 'x', 'y')]);
    expect((await get<ScheduleSlot[]>('/schedule')).map((s) => s.artist)).toEqual(['New']);
  });

  test('rejects an impossible date', async () => {
    expect((await send('/schedule/import', { night: '2026-13-40', slots: [] })).status).toBe(400);
  });
});
