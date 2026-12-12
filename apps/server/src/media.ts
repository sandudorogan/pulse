// Clips, master-feed segments, the schedule, and the files behind them. Spec section 5.
import { mkdirSync } from 'node:fs';
import { rename, rm } from 'node:fs/promises';
import { join } from 'node:path';
import {
  LATE_AFTER_SECONDS, SAMPLE_DEVICE_ID, SEGMENT_SECONDS, type SampleVideo, type ScheduleImportResponse, type Segment,
} from '@pulse/shared';
import { Hono } from 'hono';
import { z } from 'zod';
import type { ClipChecker } from './clipCheck';
import type { Store } from './db';
import { probe, thumbnail, toTransportStream } from './ffmpeg';
import type { Hub } from './hub';
import { isDate, toServerTimeOnNight } from './schedule';

const FOLDERS = ['clips', 'thumbs', 'segments', 'raw'] as const;
const SERVED = ['clips', 'thumbs', 'segments'];
const FILE_NAME = /^[A-Za-z0-9_-]+\.(mp4|jpg|ts)$/;
const TYPES = { mp4: 'video/mp4', jpg: 'image/jpeg', ts: 'video/mp2t' } as const;

const wholeNumber = z.coerce.number().int().nonnegative();
const clipFields = z.object({
  // The id becomes a file name, so it may not hold path characters.
  id: z.string().regex(/^[A-Za-z0-9_-]{1,100}$/),
  promptId: z.string(),
  deviceId: z.string().min(1),
  recordedAt: wholeNumber,
  durationMs: wholeNumber,
});
const segmentFields = z.object({
  deviceId: z.string().min(1),
  seq: wholeNumber,
  startedAt: wholeNumber,
  durationMs: wholeNumber,
});
const sampleBody = z.object({ startedAt: wholeNumber });
/** Shipped in apps/web/public, so it sits in the built web folder the server already serves. */
const SAMPLE_FILE = 'sample-stage.mp4';
const clipQuery = z.object({
  promptId: z.string().optional(),
  from: z.coerce.number().optional(),
  to: z.coerce.number().optional(),
  status: z.enum(['uploaded', 'kept', 'rejected', 'review']).optional(),
  late: z.enum(['true', 'false']).optional(),
  sort: z.enum(['time', 'brightness', 'duration']).default('time'),
  q: z.string().optional(),
});
const dayOffset = z.number().int().min(0).max(6).optional();
const slotBody = z.object({
  stage: z.string().trim().min(1).max(100),
  artist: z.string().trim().min(1).max(200),
  startsAt: z.string(),
  endsAt: z.string(),
  startDay: dayOffset,
  endDay: dayOffset,
  endGuessed: z.boolean(),
});
const scheduleBody = z.object({
  night: z.string().refine(isDate, 'night must be YYYY-MM-DD'),
  slots: z.array(z.unknown()).max(500),
});

/** Multipart body split into checked fields and the uploaded file. */
async function form<T>(req: { formData(): Promise<FormData> }, schema: z.ZodType<T>) {
  const data = await req.formData().catch(() => null);
  const file = data?.get('file');
  if (!data || !(file instanceof Blob) || file.size === 0) return { error: 'a multipart "file" is required' } as const;
  const values: Record<string, unknown> = {};
  data.forEach((value, name) => {
    values[name] = value;
  });
  const fields = schema.safeParse(values);
  if (!fields.success) return { error: z.prettifyError(fields.error) } as const;
  return { fields: fields.data, file } as const;
}

/** One byte range of a stored segment, fetched by the player on its own. */
interface Piece {
  seconds: number;
  /** "length@offset", or null for the whole file. */
  range: string | null;
}

function parseIndex(text: string): Piece[] {
  const pieces: Piece[] = [];
  let seconds = 0;
  for (const line of text.split('\n')) {
    if (line.startsWith('#EXTINF:')) seconds = Number.parseFloat(line.slice('#EXTINF:'.length));
    else if (line.startsWith('#EXT-X-BYTERANGE:')) pieces.push({ seconds, range: line.slice('#EXT-X-BYTERANGE:'.length) });
  }
  return pieces;
}

/** Writes beside the target first, so a half-written file is never served. */
async function save(file: Blob, path: string) {
  const part = `${path}.${crypto.randomUUID()}.part`;
  await Bun.write(part, file);
  await rename(part, path);
}

export function createMedia(store: Store, hub: Hub, dataDir: string, checker: ClipChecker, webDir: string | null) {
  for (const folder of FOLDERS) mkdirSync(join(dataDir, folder), { recursive: true });
  const api = new Hono();

  const segmentFile = (id: string, extension: 'ts' | 'm3u8') => join(dataDir, 'segments', `${id}.${extension}`);
  const remux = (input: string, id: string) =>
    toTransportStream(input, segmentFile(id, 'ts'), segmentFile(id, 'm3u8'), SEGMENT_SECONDS);

  const pieces = new Map<string, Piece[]>();
  /** A recording in HLS pieces of about SEGMENT_SECONDS, so the player never waits for a whole long file.
   * They add up to the probed length the editor's timeline uses. Segments stored before indexing are one piece. */
  async function piecesOf(segment: Segment): Promise<Piece[]> {
    const known = pieces.get(segment.id);
    if (known) return known;
    const index = Bun.file(segmentFile(segment.id, 'm3u8'));
    const total = segment.durationMs / 1000;
    const found = (await index.exists()) ? parseIndex(await index.text()) : [];
    const list = found.length ? found : [{ seconds: total, range: null }];
    list.at(-1)!.seconds = total - list.slice(0, -1).reduce((sum, p) => sum + p.seconds, 0);
    pieces.set(segment.id, list);
    return list;
  }

  const sample = webDir ? join(webDir, SAMPLE_FILE) : null;
  let sampleMs: number | undefined;
  /** The sample's length in ms, or null when this server has no readable sample. */
  async function sampleLength(): Promise<number | null> {
    if (!sample || !(await Bun.file(sample).exists())) return null;
    if (sampleMs === undefined) {
      const { hasVideo, seconds } = await probe(sample);
      sampleMs = hasVideo ? Math.round(seconds * 1000) : 0;
    }
    return sampleMs || null;
  }

  api.post('/clips', async (c) => {
    const upload = await form(c.req, clipFields);
    if ('error' in upload) return c.json({ error: upload.error }, 400);
    const { fields, file } = upload;
    const existing = store.getClip(fields.id);
    if (existing) return c.json(existing);
    const prompt = fields.promptId ? store.getPrompt(fields.promptId) : null;
    if ((fields.promptId && !prompt) || !store.getDevice(fields.deviceId)) {
      return c.json({ error: 'unknown prompt or device' }, 404);
    }

    const path = join(dataDir, 'clips', `${fields.id}.mp4`);
    await save(file, path);
    const middle = fields.durationMs / 2000;
    const hasThumb = await thumbnail(path, join(dataDir, 'thumbs', `${fields.id}.jpg`), middle, 512);
    store.insertClip({
      ...fields,
      late: !!prompt && fields.recordedAt > prompt.showAt + LATE_AFTER_SECONDS * 1000,
      file: `${fields.id}.mp4`,
      thumb: hasThumb ? `${fields.id}.jpg` : null,
      uploadedAt: Date.now(),
    });
    const clip = store.getClip(fields.id)!;
    hub.toPanels({ type: 'clip', clip });
    checker.add(clip.id);
    return c.json(clip, 201);
  });

  api.get('/clips', (c) => {
    const query = clipQuery.safeParse(c.req.query());
    if (!query.success) return c.json({ error: z.prettifyError(query.error) }, 400);
    const { late, ...rest } = query.data;
    return c.json(store.listClips({ ...rest, late: late === undefined ? undefined : late === 'true' }));
  });

  api.patch('/clips/:id', async (c) => {
    const body = z.object({ status: z.enum(['kept', 'rejected']) }).safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: z.prettifyError(body.error) }, 400);
    const id = c.req.param('id');
    if (!store.getClip(id)) return c.json({ error: 'unknown clip' }, 404);
    store.setClipStatus(id, body.data.status);
    const clip = store.getClip(id)!;
    hub.toPanels({ type: 'clip', clip });
    return c.json(clip);
  });

  api.post('/segments', async (c) => {
    const upload = await form(c.req, segmentFields);
    if ('error' in upload) return c.json({ error: upload.error }, 400);
    const { fields, file } = upload;
    if (store.getDevice(fields.deviceId)?.role !== 'master') return c.json({ error: 'not a master device' }, 403);
    const existing = store.findSegment(fields.deviceId, fields.seq);
    if (existing) return c.json(existing);

    const id = crypto.randomUUID();
    // The master app records .mov; ffmpeg reads the container from the content.
    const raw = join(dataDir, 'raw', `${id}.mov`);
    await save(file, raw);
    // Camera startup and saving the file take time outside the recorded frames.
    const { hasVideo, seconds } = await probe(raw);
    const durationMs = Math.round(seconds * 1000);
    if (!hasVideo || !durationMs) {
      await rm(raw, { force: true });
      return c.json({ error: 'not a readable video' }, 422);
    }
    if (!(await remux(raw, id))) {
      await rm(raw, { force: true });
      return c.json({ error: 'could not process recording' }, 500);
    }
    const hasThumb = await thumbnail(raw, join(dataDir, 'thumbs', `${id}.jpg`), 0, 160);
    store.insertSegment({ ...fields, durationMs, id, file: `${id}.ts`, thumb: hasThumb ? `${id}.jpg` : null });
    const segment = store.findSegment(fields.deviceId, fields.seq)!;
    hub.toPanels({ type: 'segment', segment });
    return c.json(segment, 201);
  });

  api.get('/segments', (c) => c.json(store.listSegments()));

  // The editor's "+ Sample": the server files its own copy, so the video never makes the
  // round trip to the browser, which took minutes through a tunnel.
  api.get('/segments/sample', async (c) => {
    const durationMs = await sampleLength();
    if (!durationMs) return c.json({ error: 'no sample video on this server' }, 404);
    return c.json({ durationMs } satisfies SampleVideo);
  });

  api.post('/segments/sample', async (c) => {
    const durationMs = await sampleLength();
    if (!sample || !durationMs) return c.json({ error: 'no sample video on this server' }, 404);
    const body = sampleBody.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: z.prettifyError(body.error) }, 400);

    if (store.getDevice(SAMPLE_DEVICE_ID)?.role !== 'master') {
      store.upsertDevice(
        { id: SAMPLE_DEVICE_ID, platform: 'ios', role: 'master', name: 'Uploaded stage video', clockOffsetMs: 0 },
        Date.now(),
      );
    }
    const id = crypto.randomUUID();
    if (!(await remux(sample, id))) {
      return c.json({ error: 'the sample video could not be read' }, 500);
    }
    const hasThumb = await thumbnail(sample, join(dataDir, 'thumbs', `${id}.jpg`), 0, 160);
    // A new number per call, so a second click adds a second copy.
    let seq = Date.now();
    while (store.findSegment(SAMPLE_DEVICE_ID, seq)) seq++;
    store.insertSegment({
      id, deviceId: SAMPLE_DEVICE_ID, seq, startedAt: body.data.startedAt, durationMs,
      file: `${id}.ts`, thumb: hasThumb ? `${id}.jpg` : null,
    });
    const segment = store.findSegment(SAMPLE_DEVICE_ID, seq)!;
    hub.toPanels({ type: 'segment', segment });
    return c.json(segment, 201);
  });

  api.get('/master/live.m3u8', async (c) => {
    const segments = store.listSegments();
    const cut = await Promise.all(segments.map(piecesOf));
    const longest = Math.max(7, ...cut.flat().map((p) => Math.ceil(p.seconds)));
    const lines = [
      '#EXTM3U', '#EXT-X-VERSION:4', `#EXT-X-TARGETDURATION:${longest}`,
      '#EXT-X-MEDIA-SEQUENCE:0', '#EXT-X-PLAYLIST-TYPE:EVENT',
      ...segments.flatMap((s, i) => [
        '#EXT-X-DISCONTINUITY',
        `#EXT-X-PROGRAM-DATE-TIME:${new Date(s.startedAt).toISOString()}`,
        ...cut[i]!.flatMap((p) => [
          `#EXTINF:${p.seconds.toFixed(3)},`,
          ...(p.range ? [`#EXT-X-BYTERANGE:${p.range}`] : []),
          s.fileUrl,
        ]),
      ]),
    ];
    return c.body(`${lines.join('\n')}\n`, 200, {
      'content-type': 'application/vnd.apple.mpegurl',
      'cache-control': 'no-store',
    });
  });

  api.post('/schedule/import', async (c) => {
    const body = scheduleBody.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: z.prettifyError(body.error) }, 400);
    const { night } = body.data;
    const rejected: ScheduleImportResponse['rejected'] = [];
    const slots = body.data.slots.flatMap((raw, index) => {
      const slot = slotBody.safeParse(raw);
      if (!slot.success) {
        rejected.push({ index, reason: z.prettifyError(slot.error) });
        return [];
      }
      const startsAt = toServerTimeOnNight(night, slot.data.startsAt, slot.data.startDay);
      const point = slot.data.endsAt === '' && slot.data.startDay !== undefined;
      const endsAt = point ? startsAt : toServerTimeOnNight(night, slot.data.endsAt, slot.data.endDay);
      if (startsAt === null || endsAt === null) {
        rejected.push({ index, reason: 'times must be HH:MM' });
        return [];
      }
      if (!point && endsAt <= startsAt) {
        rejected.push({ index, reason: 'ends before it starts' });
        return [];
      }
      return [{ ...slot.data, id: crypto.randomUUID(), night, startsAt, endsAt, source: 'import' as const }];
    });
    // Nothing readable must not wipe a night that was imported before.
    if (slots.length) {
      store.replaceNight(night, slots);
      hub.toPanels({ type: 'schedule', night });
      hub.toPhones({ type: 'schedule', slots: store.listSchedule() });
    }
    return c.json({ stored: slots.length, rejected } satisfies ScheduleImportResponse);
  });

  api.get('/schedule', (c) => c.json(store.listSchedule(c.req.query('night'))));

  /** A stored upload. Range requests let the browser seek. */
  async function serveFile(folder: string, name: string, range: string | undefined): Promise<Response> {
    const missing = new Response('not found', { status: 404 });
    if (!SERVED.includes(folder) || !FILE_NAME.test(name)) return missing;
    const file = Bun.file(join(dataDir, folder, name));
    if (!(await file.exists())) return missing;
    const headers: Record<string, string> = {
      'content-type': TYPES[name.split('.')[1] as keyof typeof TYPES],
      'accept-ranges': 'bytes',
    };
    const match = /^bytes=(\d*)-(\d*)$/.exec(range ?? '');
    if (!match || (!match[1] && !match[2])) return new Response(file, { headers });
    // "bytes=-500" means the last 500 bytes.
    const start = match[1] ? Number(match[1]) : Math.max(0, file.size - Number(match[2]));
    const end = match[1] && match[2] ? Math.min(Number(match[2]), file.size - 1) : file.size - 1;
    if (start > end) {
      return new Response(null, { status: 416, headers: { 'content-range': `bytes */${file.size}` } });
    }
    headers['content-range'] = `bytes ${start}-${end}/${file.size}`;
    return new Response(file.slice(start, end + 1), { status: 206, headers });
  }

  return { api, serveFile };
}
