// The editor's "+ Sample": the server adds its own copy of the sample stage video as master
// footage, so the 8 MB file never travels to the browser and back.
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { SAMPLE_DEVICE_ID, type Device, type SampleVideo, type Segment } from '@pulse/shared';
import { startServer, type RunningServer } from '../src/server';

const KEY = 'test-key';
const headers = { 'x-pulse-key': KEY };
const dir = mkdtempSync(join(tmpdir(), 'pulse-sample-'));
let withSample: RunningServer;
let without: RunningServer;

const api = (server: RunningServer, path: string, body?: unknown) =>
  fetch(`http://localhost:${server.port}/api${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { ...headers, 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

beforeAll(() => {
  const webDir = join(dir, 'web');
  mkdirSync(webDir);
  const made = Bun.spawnSync([
    'ffmpeg', '-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=size=320x180:rate=30:duration=2',
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', join(webDir, 'sample-stage.mp4'),
  ]);
  if (made.exitCode !== 0) throw new Error('ffmpeg is needed for these tests');
  withSample = startServer({ port: 0, key: KEY, dbPath: ':memory:', dataDir: join(dir, 'a'), webDir });
  without = startServer({ port: 0, key: KEY, dbPath: ':memory:', dataDir: join(dir, 'b'), webDir: null });
});
afterAll(async () => {
  await withSample.stop();
  await without.stop();
  rmSync(dir, { recursive: true, force: true });
});

describe('sample stage video', () => {
  test('tells the editor how long the sample is', async () => {
    const res = await api(withSample, '/segments/sample');
    expect(res.status).toBe(200);
    const { durationMs } = (await res.json()) as SampleVideo;
    expect(durationMs).toBeGreaterThan(1900);
    expect(durationMs).toBeLessThan(2100);
  });

  test('adds the sample as master footage at the given start, once per click', async () => {
    const startedAt = Date.UTC(2026, 11, 12, 21, 0, 0);
    const res = await api(withSample, '/segments/sample', { startedAt });
    expect(res.status).toBe(201);
    const segment = (await res.json()) as Segment;
    expect(segment).toMatchObject({ deviceId: SAMPLE_DEVICE_ID, startedAt });
    expect(segment.durationMs).toBeGreaterThan(1900);

    const ts = new Uint8Array(await (await fetch(`http://localhost:${withSample.port}${segment.fileUrl}`, { headers })).arrayBuffer());
    expect(ts[0]).toBe(0x47); // MPEG-TS sync byte

    const devices = (await (await api(withSample, '/devices')).json()) as Device[];
    expect(devices.find((d) => d.id === SAMPLE_DEVICE_ID)).toMatchObject({ role: 'master' });

    expect((await api(withSample, '/segments/sample', { startedAt: startedAt + 60_000 })).status).toBe(201);
    expect((await (await api(withSample, '/segments')).json()) as Segment[]).toHaveLength(2);
  });

  test('refuses a missing start', async () => {
    expect((await api(withSample, '/segments/sample', {})).status).toBe(400);
  });

  test('says so when the server has no sample video', async () => {
    expect((await api(without, '/segments/sample')).status).toBe(404);
    expect((await api(without, '/segments/sample', { startedAt: Date.now() })).status).toBe(404);
  });
});
