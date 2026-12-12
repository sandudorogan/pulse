import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type {
  ActivePromptResponse, Device, PromptDetail, ScheduleResponse, ServerToPanel, ServerToPhone, TimeResponse,
} from '@pulse/shared';
import { startServer, type RunningServer } from '../src/server';

const KEY = 'test-key';
const scratch = mkdtempSync(join(tmpdir(), 'pulse-'));
let server: RunningServer;

beforeEach(() => {
  server = startServer({ port: 0, key: KEY, dbPath: ':memory:', dataDir: scratch, webDir: null });
});
afterEach(() => server.stop());

function api(path: string, init: { method?: string; body?: unknown; key?: string | null } = {}) {
  const headers: Record<string, string> = {};
  const key = init.key === undefined ? KEY : init.key;
  if (key !== null) headers['x-pulse-key'] = key;
  if (init.body !== undefined) headers['content-type'] = 'application/json';
  return fetch(`http://localhost:${server.port}/api${path}`, {
    method: init.method ?? 'GET',
    headers,
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
}

async function enroll(id: string, over: Partial<Device> = {}, join = true) {
  await api('/devices', {
    method: 'POST',
    body: { id, platform: 'android', role: 'attendee', name: id, clockOffsetMs: 12, ...over },
  });
  if (join) await api(`/devices/${id}/join`, { method: 'POST' });
}

async function devices(): Promise<Device[]> {
  return (await (await api('/devices')).json()) as Device[];
}

async function connect<T>(query: string) {
  const ws = new WebSocket(`ws://localhost:${server.port}/ws?${query}&key=${KEY}`);
  const inbox: T[] = [];
  ws.onmessage = (e) => inbox.push(JSON.parse(String(e.data)) as T);
  await new Promise<void>((resolve, reject) => {
    ws.onopen = () => resolve();
    ws.onerror = () => reject(new Error('socket refused'));
  });
  return { ws, inbox };
}

async function until(check: () => boolean | Promise<boolean>) {
  for (let i = 0; i < 200; i++) {
    if (await check()) return;
    await Bun.sleep(5);
  }
  throw new Error('condition never became true');
}

describe('auth', () => {
  test('refuses a request without the right key', async () => {
    expect((await api('/time', { key: null })).status).toBe(401);
    expect((await api('/time', { key: 'wrong' })).status).toBe(401);
  });

  test('refuses a socket without the right key', async () => {
    const ws = new WebSocket(`ws://localhost:${server.port}/ws?role=panel&key=wrong`);
    const opened = await new Promise<boolean>((resolve) => {
      ws.onopen = () => resolve(true);
      ws.onerror = () => resolve(false);
      ws.onclose = () => resolve(false);
    });
    expect(opened).toBe(false);
  });
});

test('phones receive the current timetable when a schedule is imported', async () => {
  await enroll('a');
  const phone = await connect<ServerToPhone>('role=phone&deviceId=a');
  const slot = { artist: 'Opener', stage: 'Main', startsAt: '19:00', endsAt: '20:00', endGuessed: false };
  for (const night of ['2026-12-12', '2026-12-13']) {
    await api('/schedule/import', { method: 'POST', body: { night, slots: [slot] } });
  }
  await until(() => phone.inbox.length === 2);
  const slots = await (await api('/schedule')).json() as ScheduleResponse;
  expect(slots).toHaveLength(2);
  expect(phone.inbox[1]).toEqual({ type: 'schedule', slots });
  phone.ws.close();
});

test('GET /time returns the server clock', async () => {
  const before = Date.now();
  const { now } = (await (await api('/time')).json()) as TimeResponse;
  expect(now).toBeGreaterThanOrEqual(before);
  expect(now).toBeLessThanOrEqual(Date.now());
});

describe('devices', () => {
  test('creates, then updates without losing enrolment or push token', async () => {
    await enroll('a', { pushToken: 'tok' });
    await enroll('a', { name: 'renamed', clockOffsetMs: -40 }, false);
    const [d, ...rest] = await devices();
    expect(rest).toHaveLength(0);
    expect(d).toMatchObject({
      id: 'a', name: 'renamed', clockOffsetMs: -40, pushToken: 'tok', joined: true,
      simDelayMs: 0, connected: false,
    });
  });

  test('rejects a bad body', async () => {
    const res = await api('/devices', { method: 'POST', body: { id: 'a', platform: 'windows' } });
    expect(res.status).toBe(400);
  });

  test('join of an unknown phone is 404', async () => {
    expect((await api('/devices/nope/join', { method: 'POST' })).status).toBe(404);
  });

  test('connected follows the socket', async () => {
    await enroll('a');
    const { ws } = await connect('role=phone&deviceId=a');
    await until(async () => (await devices())[0]!.connected);
    ws.close();
    await until(async () => !(await devices())[0]!.connected);
  });
});

describe('fire', () => {
  const fire = async (body: object = {}) => {
    const res = await api('/prompts', { method: 'POST', body: { kind: 'key', label: 'Main', ...body } });
    return { res, prompt: (await res.json()) as PromptDetail };
  };
  const active = async (id: string) =>
    (await (await api(`/prompts/active?deviceId=${id}`)).json()) as ActivePromptResponse;

  test('sends the prompt over the socket to enrolled attendee phones only', async () => {
    await enroll('a');
    await enroll('notJoined', {}, false);
    await enroll('master', { role: 'master', platform: 'ios' });
    const a = await connect<ServerToPhone>('role=phone&deviceId=a');
    const n = await connect<ServerToPhone>('role=phone&deviceId=notJoined');
    const m = await connect<ServerToPhone>('role=phone&deviceId=master');
    const panel = await connect<ServerToPanel>('role=panel');

    const before = Date.now();
    const { res, prompt } = await fire({ leadSeconds: 20, expirySeconds: 60 });
    expect(res.status).toBe(201);
    expect(prompt.showAt).toBeGreaterThanOrEqual(before + 20_000);
    expect(prompt.expiresAt).toBe(prompt.showAt + 60_000);
    expect(prompt.deliveries.map((d) => d.deviceId)).toEqual(['a']);
    expect(prompt.counts.sent).toBe(1);

    await until(() => a.inbox.some((x) => x.type === 'prompt'));
    expect(a.inbox.find((x) => x.type === 'prompt')).toEqual({
      type: 'prompt',
      prompt: {
        promptId: prompt.promptId, kind: 'key', label: 'Main',
        showAt: prompt.showAt, expiresAt: prompt.expiresAt,
      },
    });
    await until(() => panel.inbox.some((x) => x.type === 'prompt'));
    await Bun.sleep(20);
    expect(n.inbox.filter((x) => x.type === 'prompt')).toHaveLength(0);
    expect(m.inbox.filter((x) => x.type === 'prompt')).toHaveLength(0);
    for (const c of [a, n, m, panel]) c.ws.close();
  });

  test('a targeted phone that is offline still finds the prompt', async () => {
    await enroll('a');
    await enroll('b');
    const { prompt } = await fire({ deviceIds: ['a'] });
    expect(prompt.counts.sent).toBe(0);
    expect(prompt.deliveries[0]!.sentAt).toBeNull();
    expect((await active('a')).prompt?.promptId).toBe(prompt.promptId);
    expect((await active('a')).filmed).toBe(false);
    expect((await active('b')).prompt).toBeNull();
  });

  test('uses the default lead and expiry', async () => {
    const before = Date.now();
    const { prompt } = await fire();
    expect(prompt.showAt - before).toBeGreaterThanOrEqual(15_000);
    expect(prompt.showAt - before).toBeLessThan(16_000);
    expect(prompt.expiresAt - prompt.showAt).toBe(600_000);
  });

  test('rejects a lead outside 5 to 60 seconds', async () => {
    expect((await fire({ leadSeconds: 2 })).res.status).toBe(400);
    expect((await fire({ leadSeconds: 61 })).res.status).toBe(400);
  });
});
