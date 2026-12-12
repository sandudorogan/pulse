import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { generateKeyPairSync, verify } from 'node:crypto';
import type { ActivePromptResponse, Device, PromptDetail, ServerToPanel } from '@pulse/shared';
import { createFcmSender, type PushSender } from '../src/fcm';
import { startServer, type RunningServer } from '../src/server';

const KEY = 'test-key';
const scratch = mkdtempSync(join(tmpdir(), 'pulse-'));
let server: RunningServer;
let pushes: { token: string; data: Record<string, string>; ttl: number }[];
let pushAnswer: string;

beforeEach(() => {
  pushes = [];
  pushAnswer = 'ok';
  const push: PushSender = async (token, data, ttl) => {
    pushes.push({ token, data: { ...data }, ttl });
    return pushAnswer;
  };
  server = startServer({ port: 0, key: KEY, dbPath: ':memory:', dataDir: scratch, webDir: null, push });
});
afterEach(() => server.stop());

async function api<T>(path: string, method = 'GET', body?: unknown) {
  const res = await fetch(`http://localhost:${server.port}/api${path}`, {
    method,
    headers: { 'x-pulse-key': KEY, 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  return { status: res.status, body: (text ? JSON.parse(text) : undefined) as T };
}

async function enroll(id: string, over: Partial<Device> = {}) {
  await api('/devices', 'POST', {
    id, platform: 'android', role: 'attendee', name: id, clockOffsetMs: 1000, ...over,
  });
  await api(`/devices/${id}/join`, 'POST');
}
const fire = async (body: object = {}) =>
  (await api<PromptDetail>('/prompts', 'POST', { kind: 'key', label: 'Main', ...body })).body;
const detail = async (id: string) => (await api<PromptDetail>(`/prompts/${id}`)).body;
const active = async (id: string) =>
  (await api<ActivePromptResponse>(`/prompts/active?deviceId=${id}`)).body;

describe('PATCH /devices/:id', () => {
  test('sets name and delay, and the phone signing in again does not undo them', async () => {
    await enroll('a');
    const res = await api<Device>('/devices/a', 'PATCH', { name: 'Left phone', simDelayMs: 3000 });
    expect(res.body).toMatchObject({ name: 'Left phone', simDelayMs: 3000 });
    await enroll('a', { name: 'android-x1' });
    const [d] = (await api<Device[]>('/devices')).body;
    expect(d).toMatchObject({ name: 'Left phone', simDelayMs: 3000 });
  });

  test('rejects an unknown phone and a delay over 10 s', async () => {
    await enroll('a');
    expect((await api('/devices/nope', 'PATCH', { simDelayMs: 0 })).status).toBe(404);
    expect((await api('/devices/a', 'PATCH', { simDelayMs: 10_001 })).status).toBe(400);
  });
});

test('a delayed phone gets the prompt only at its planned time', async () => {
  await enroll('a', { pushToken: 'tok-a' });
  await api('/devices/a', 'PATCH', { simDelayMs: 150 });
  const before = Date.now();
  const prompt = await fire();

  expect(prompt.deliveries[0]!.plannedSendAt).toBeGreaterThanOrEqual(before + 150);
  expect(prompt.deliveries[0]!.sentAt).toBeNull();
  expect(pushes).toHaveLength(0);
  expect((await active('a')).prompt).toBeNull();

  await Bun.sleep(220);
  const [delivery] = (await detail(prompt.promptId)).deliveries;
  expect(delivery!.sentAt).toBeGreaterThanOrEqual(delivery!.plannedSendAt - 5);
  expect(pushes).toHaveLength(1);
  expect((await active('a')).prompt?.promptId).toBe(prompt.promptId);
});

describe('push', () => {
  test('goes to Android with the prompt as strings and times on the phone clock', async () => {
    await enroll('a', { pushToken: 'tok-a' });
    await enroll('i', { platform: 'ios', pushToken: 'tok-i' });
    const prompt = await fire({ leadSeconds: 20 });
    await Bun.sleep(20);

    expect(pushes.map((p) => p.token)).toEqual(['tok-a']);
    expect(pushes[0]!.data).toEqual({
      promptId: prompt.promptId,
      kind: 'key',
      label: 'Main',
      showAt: String(prompt.showAt),
      expiresAt: String(prompt.expiresAt),
      showAtDevice: String(prompt.showAt - 1000),
      expiresAtDevice: String(prompt.expiresAt - 1000),
    });
    expect(pushes[0]!.ttl).toBeGreaterThanOrEqual(79);
    expect(pushes[0]!.ttl).toBeLessThanOrEqual(80);

    const rows = (await detail(prompt.promptId)).deliveries;
    expect(rows.find((r) => r.deviceId === 'a')).toMatchObject({ channel: 'fcm', pushResult: 'ok' });
    expect(rows.find((r) => r.deviceId === 'a')!.sentAt).not.toBeNull();
    expect(rows.find((r) => r.deviceId === 'i')).toMatchObject({
      channel: 'ws', pushResult: null, sentAt: null,
    });
  });

  test('records a failed push and does not count it as sent', async () => {
    pushAnswer = 'UNREGISTERED';
    await enroll('a', { pushToken: 'stale' });
    const prompt = await fire();
    await Bun.sleep(20);
    const after = await detail(prompt.promptId);
    expect(after.deliveries[0]).toMatchObject({ pushResult: 'UNREGISTERED', sentAt: null });
    expect(after.counts.sent).toBe(0);
  });
});

describe('acks', () => {
  test('keeps the first time of each kind, counts them and tells the panel', async () => {
    await enroll('a');
    const panel = new WebSocket(`ws://localhost:${server.port}/ws?role=panel&key=${KEY}`);
    const events: ServerToPanel[] = [];
    panel.onmessage = (e) => events.push(JSON.parse(String(e.data)));
    await new Promise((r) => (panel.onopen = r));
    const prompt = await fire();
    const path = `/prompts/${prompt.promptId}/ack`;
    const at = prompt.showAt - 4000;

    expect((await api(path, 'POST', { deviceId: 'a', type: 'received', at })).status).toBe(204);
    await api(path, 'POST', { deviceId: 'a', type: 'received', at: at + 999 });
    await api(path, 'POST', { deviceId: 'a', type: 'opened', at: prompt.showAt + 500 });

    const after = await detail(prompt.promptId);
    expect(after.deliveries[0]).toMatchObject({ receivedAt: at, openedAt: prompt.showAt + 500 });
    expect(after.counts.receivedBeforeShowAt).toBe(1);
    await Bun.sleep(20);
    expect(events.filter((e) => e.type === 'delivery').at(-1)).toMatchObject({
      delivery: { receivedAt: at, openedAt: prompt.showAt + 500 },
    });
    panel.close();
  });

  test('refuses a phone or prompt it never sent to', async () => {
    await enroll('a');
    const prompt = await fire();
    const body = { type: 'received', at: Date.now() };
    expect((await api(`/prompts/${prompt.promptId}/ack`, 'POST', { ...body, deviceId: 'x' })).status).toBe(404);
    expect((await api('/prompts/none/ack', 'POST', { ...body, deviceId: 'a' })).status).toBe(404);
  });
});

test('GET /prompts lists the newest first', async () => {
  const first = await fire();
  const second = await fire({ label: 'Second' });
  const list = (await api<PromptDetail[]>('/prompts')).body;
  expect(list.map((p) => p.promptId)).toEqual([second.promptId, first.promptId]);
  expect((await api('/prompts/none')).status).toBe(404);
});

test('the FCM sender signs a token request once and posts to the v1 endpoint', async () => {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });
  const calls: { url: string; init: RequestInit }[] = [];
  const fakeFetch = async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    if (url.includes('token')) return Response.json({ access_token: 'at', expires_in: 3600 });
    return calls.length > 3
      ? Response.json({ error: { status: 'NOT_FOUND', details: [{ errorCode: 'UNREGISTERED' }] } }, { status: 404 })
      : Response.json({ name: 'projects/p/messages/1' });
  };
  const send = createFcmSender(
    { project_id: 'p', client_email: 'svc@p.test', private_key: privateKey, token_uri: 'https://auth.test/token' },
    fakeFetch,
  );

  expect(await send('device-token', { promptId: '1' } as never, 75)).toBe('ok');
  expect(await send('device-token', { promptId: '2' } as never, 75)).toBe('ok');
  expect(await send('gone', { promptId: '3' } as never, 75)).toBe('UNREGISTERED');
  expect(calls.filter((c) => c.url === 'https://auth.test/token')).toHaveLength(1);

  const assertion = new URLSearchParams(String(calls[0]!.init.body)).get('assertion')!;
  const [head, claims, signature] = assertion.split('.') as [string, string, string];
  expect(verify('RSA-SHA256', Buffer.from(`${head}.${claims}`), publicKey, Buffer.from(signature, 'base64url'))).toBe(true);
  expect(JSON.parse(Buffer.from(claims, 'base64url').toString())).toMatchObject({
    iss: 'svc@p.test', aud: 'https://auth.test/token',
    scope: 'https://www.googleapis.com/auth/firebase.messaging',
  });

  expect(calls[1]!.url).toBe('https://fcm.googleapis.com/v1/projects/p/messages:send');
  expect((calls[1]!.init.headers as Record<string, string>).authorization).toBe('Bearer at');
  expect(JSON.parse(String(calls[1]!.init.body))).toEqual({
    message: { token: 'device-token', data: { promptId: '1' }, android: { priority: 'HIGH', ttl: '75s' } },
  });
});
