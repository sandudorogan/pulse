import { afterAll, afterEach, beforeAll, describe, expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Clip, PromptDetail } from '@pulse/shared';
import { startServer, type RunningServer } from '../src/server';
import { createClaudeVision, type Verdict, type Vision } from '../src/vision';

const KEY = 'test-key';
const dir = mkdtempSync(join(tmpdir(), 'pulse-check-'));
const videos: Record<'good' | 'black' | 'short', Blob> = {} as never;
const headers = { 'x-pulse-key': KEY };

const fine: Verdict = {
  usable: true, offensive: false, reasons: [], description: 'Crowd under pink lights', tags: ['crowd'],
};

async function film(name: string, source: string, pixels = 'yuv420p'): Promise<Blob> {
  const path = join(dir, `${name}.mp4`);
  const made = Bun.spawnSync([
    'ffmpeg', '-v', 'error', '-y', '-f', 'lavfi', '-i', source, '-c:v', 'libx264', '-pix_fmt', pixels, path,
  ]);
  if (made.exitCode !== 0) throw new Error('ffmpeg is needed for these tests');
  return new Blob([await Bun.file(path).arrayBuffer()]);
}

beforeAll(async () => {
  videos.good = await film('good', 'testsrc=size=320x180:rate=30:duration=3');
  videos.black = await film('black', 'color=black:size=320x180:rate=30:duration=3');
  videos.short = await film('short', 'testsrc=size=320x180:rate=30:duration=1');
});

let server: RunningServer | undefined;
afterEach(async () => {
  await server?.stop();
  server = undefined;
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const url = (path: string) => `http://localhost:${server!.port}/api${path}`;
const send = (path: string, body: unknown, method = 'POST') =>
  fetch(url(path), { method, headers: { ...headers, 'content-type': 'application/json' }, body: JSON.stringify(body) });

let run = 0;
/** A server with its own data, one enrolled phone and one open prompt. */
async function boot(vision: Vision | null, name = `run${++run}`) {
  server = startServer({
    port: 0, key: KEY, dbPath: join(dir, `${name}.sqlite`), dataDir: join(dir, name), webDir: null,
    vision, retryDelayMs: 5,
  });
  await send('/devices', { id: 'a', platform: 'android', role: 'attendee', name: 'a', clockOffsetMs: 0 });
  await send('/devices/a/join', {});
  const prompt = (await (await send('/prompts', { kind: 'key', label: 'Main' })).json()) as PromptDetail;
  return { name, prompt };
}

async function upload(prompt: PromptDetail, video: Blob, id = 'clip-1') {
  const form = new FormData();
  const fields = { id, promptId: prompt.promptId, deviceId: 'a', recordedAt: prompt.showAt, durationMs: 3000 };
  for (const [k, v] of Object.entries(fields)) form.append(k, String(v));
  form.append('file', video, 'take.mp4');
  expect((await fetch(url('/clips'), { method: 'POST', headers, body: form })).status).toBe(201);
}

async function clip(id = 'clip-1'): Promise<Clip> {
  const all = (await (await fetch(url('/clips'), { headers })).json()) as Clip[];
  return all.find((c) => c.id === id)!;
}

async function until(done: () => boolean | Promise<boolean>) {
  for (let i = 0; i < 600; i++) {
    if (await done()) return;
    await Bun.sleep(10);
  }
  throw new Error('timed out');
}
const checked = async (id = 'clip-1') => {
  await until(async () => (await clip(id)).status !== 'uploaded');
  return clip(id);
};

describe('clip check', () => {
  test('rejects a black clip and a short one without asking the model', async () => {
    let asked = 0;
    const { prompt } = await boot(async () => (asked++, fine));
    await upload(prompt, videos.black, 'black');
    await upload(prompt, videos.short, 'short');
    expect(await checked('black')).toMatchObject({ status: 'rejected', rejectReasons: ['too_dark'], description: null });
    expect(await checked('short')).toMatchObject({ status: 'rejected', rejectReasons: ['too_short'] });
    expect(asked).toBe(0);
  });

  test('keeps what the model calls usable, from three frames', async () => {
    let frames = 0;
    const { prompt } = await boot(async (given) => ((frames = given.length), fine));
    await upload(prompt, videos.good);
    expect(await checked()).toMatchObject({
      status: 'kept', rejectReasons: [], description: 'Crowd under pink lights', tags: ['crowd'],
    });
    expect((await clip()).brightness).toBeGreaterThan(30);
    expect(frames).toBe(3);
  });

  test('reads brightness on the same scale for 10-bit video', async () => {
    const { prompt } = await boot(null);
    await upload(prompt, await film('ten', 'testsrc=size=320x180:rate=30:duration=3,format=yuv420p10le', 'yuv420p10le'));
    expect((await checked()).brightness).toBeLessThan(256);
  });

  test('rejects with reasons, and always says offensive', async () => {
    const { prompt } = await boot(async () => ({ ...fine, offensive: true, reasons: ['blurry'] }));
    await upload(prompt, videos.good);
    expect(await checked()).toMatchObject({ status: 'rejected', rejectReasons: ['blurry', 'offensive'] });
  });

  test('leaves a refusal to a person', async () => {
    const { prompt } = await boot(async () => 'refused');
    await upload(prompt, videos.good);
    expect((await checked()).status).toBe('review');
  });

  test('tries three times, then leaves it to a person', async () => {
    let tries = 0;
    const { prompt } = await boot(async () => {
      tries++;
      throw new Error('overloaded');
    });
    await upload(prompt, videos.good);
    expect((await checked()).status).toBe('review');
    expect(tries).toBe(3);
  });

  test('without a model, a readable clip goes to review', async () => {
    const { prompt } = await boot(null);
    await upload(prompt, videos.good);
    expect(await checked()).toMatchObject({ status: 'review', description: null });
  });

  test("does not overwrite an editor's decision, but still saves the description", async () => {
    const answer = Promise.withResolvers<Verdict>();
    let asked = false;
    const { prompt } = await boot(() => ((asked = true), answer.promise));
    await upload(prompt, videos.good);
    await until(() => asked);
    await send('/clips/clip-1', { status: 'kept' }, 'PATCH');
    answer.resolve({ ...fine, usable: false, reasons: ['shaky'] });
    await until(async () => (await clip()).description !== null);
    expect(await clip()).toMatchObject({
      status: 'kept', rejectReasons: [], description: 'Crowd under pink lights', tags: ['crowd'],
    });
  });

  test('finishes after a restart', async () => {
    let asked = false;
    const hangs: Vision = (_frames, signal) =>
      new Promise((_resolve, reject) => {
        asked = true;
        signal.addEventListener('abort', () => reject(new Error('aborted')));
      });
    const { prompt, name } = await boot(hangs);
    await upload(prompt, videos.good);
    await until(() => asked);
    await server!.stop();
    await boot(async () => fine, name);
    expect((await checked()).status).toBe('kept');
  });
});

describe('claude vision', () => {
  const answer = (stop_reason: string, content: unknown[]) => ({
    id: 'msg_1', type: 'message', role: 'assistant', model: 'claude-opus-5-5', content, stop_reason,
    stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 },
  });

  async function ask(reply: unknown) {
    let sent: Record<string, any> = {};
    let beta = '';
    const fake = Bun.serve({
      port: 0,
      async fetch(req) {
        sent = (await req.json()) as Record<string, any>;
        beta = req.headers.get('anthropic-beta') ?? '';
        return Response.json(reply);
      },
    });
    try {
      const vision = createClaudeVision('test', `http://localhost:${fake.port}`);
      const result = await vision([new Uint8Array([1, 2, 3])], new AbortController().signal);
      return { result, sent, beta };
    } finally {
      await fake.stop(true);
    }
  }

  test('sends the frames with a schema and reads the answer', async () => {
    const { result, sent, beta } = await ask(answer('end_turn', [{ type: 'text', text: JSON.stringify(fine) }]));
    expect(result).toEqual(fine);
    expect(sent).toMatchObject({ model: 'claude-opus-5-5', fallbacks: 'default' });
    expect(sent.output_config).toMatchObject({ effort: 'low', format: { type: 'json_schema' } });
    expect(sent.output_config.format.schema.additionalProperties).toBe(false);
    expect(sent.messages[0].content[0]).toMatchObject({ type: 'image', source: { data: 'AQID' } });
    expect(beta).toContain('server-side-fallback-2026-07-01');
  });

  test('reports a refusal', async () => {
    expect((await ask(answer('refusal', []))).result).toBe('refused');
  });

  test('treats a cut-off answer as a failed attempt', async () => {
    await expect(ask(answer('max_tokens', [{ type: 'text', text: '{"usable":' }]))).rejects.toThrow('max_tokens');
  });
});
