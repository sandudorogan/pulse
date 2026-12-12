// HTTP routes and the WebSocket endpoint. Contract: packages/shared/src/api.ts.
import {
  API_PREFIX, EXPIRY_SECONDS, KEY_HEADER, LEAD_SECONDS, LEAD_SECONDS_MAX, LEAD_SECONDS_MIN,
  WS_PATH,
  type ActivePromptResponse, type Device, type Prompt, type PromptDetail, type TimeResponse,
} from '@pulse/shared';
import { Hono, type Context } from 'hono';
import { serveStatic, upgradeWebSocket } from 'hono/bun';
import { getCookie } from 'hono/cookie';
import { z } from 'zod';
import type { ClipChecker } from './clipCheck';
import type { Store, StoredDevice } from './db';
import type { Dispatcher } from './dispatch';
import type { Hub, Socket } from './hub';
import { createMedia } from './media';

const deviceBody = z.object({
  id: z.string().min(1).max(100),
  platform: z.enum(['android', 'ios']),
  role: z.enum(['attendee', 'master']),
  name: z.string().min(1).max(100),
  pushToken: z.string().max(4096).nullish(),
  clockOffsetMs: z.number(),
});

const patchBody = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  simDelayMs: z.number().min(0).max(10_000).optional(),
});

const ackBody = z.object({
  deviceId: z.string().min(1),
  type: z.enum(['received', 'opened']),
  at: z.number(),
});

const promptBody = z.object({
  kind: z.enum(['key', 'random']),
  label: z.string().trim().min(1).max(100),
  leadSeconds: z.number().min(LEAD_SECONDS_MIN).max(LEAD_SECONDS_MAX).default(LEAD_SECONDS),
  expirySeconds: z.number().positive().max(3600).default(EXPIRY_SECONDS),
  deviceIds: z.array(z.string()).optional(),
});

async function parse<T>(c: Context, schema: z.ZodType<T>) {
  const body = await c.req.json().catch(() => undefined);
  const result = schema.safeParse(body);
  if (result.success) return { data: result.data, error: null };
  return { data: null, error: c.json({ error: z.prettifyError(result.error) }, 400) };
}

export interface AppOptions {
  key: string;
  /** Skips the key check. Only for a server that nothing else can reach. */
  open?: boolean;
  store: Store;
  hub: Hub;
  dispatcher: Dispatcher;
  checker: ClipChecker;
  /** Where uploads are stored. */
  dataDir: string;
  /** Built web app to serve, or null for the API alone. */
  webDir: string | null;
}

export function createApp({ key, open = false, store, hub, dispatcher, checker, dataDir, webDir }: AppOptions) {
  const app = new Hono();

  const withLive = (d: StoredDevice): Device => ({ ...d, connected: hub.isConnected(d.id) });
  const announceDevice = (id: string) => {
    const d = store.getDevice(id);
    if (d) hub.toPanels({ type: 'device', device: withLive(d) });
  };

  const media = createMedia(store, hub, dataDir, checker);

  // Video and image tags cannot send headers, so reading also accepts the key as a cookie.
  // Writes still need the header, which another site cannot set.
  const allowed = (c: Context) =>
    open || c.req.header(KEY_HEADER) === key || (c.req.method === 'GET' && getCookie(c, 'pulse_key') === key);

  app.get('/files/:folder/:name', (c) => {
    if (!allowed(c)) return c.json({ error: 'bad key' }, 401);
    return media.serveFile(c.req.param('folder'), c.req.param('name'), c.req.header('range'));
  });

  const api = new Hono();
  api.use(async (c, next) => {
    if (!allowed(c)) return c.json({ error: 'bad key' }, 401);
    await next();
  });
  api.route('/', media.api);

  api.get('/time', (c) => c.json({ now: Date.now() } satisfies TimeResponse));

  api.post('/devices', async (c) => {
    const { data, error } = await parse(c, deviceBody);
    if (error) return error;
    store.upsertDevice(data, Date.now());
    announceDevice(data.id);
    return c.json(withLive(store.getDevice(data.id)!));
  });

  api.post('/devices/:id/join', (c) => {
    const id = c.req.param('id');
    if (!store.getDevice(id)) return c.json({ error: 'unknown device' }, 404);
    store.joinDevice(id);
    announceDevice(id);
    return c.json(withLive(store.getDevice(id)!));
  });

  api.get('/devices', (c) => c.json(store.listDevices().map(withLive)));

  api.patch('/devices/:id', async (c) => {
    const id = c.req.param('id');
    const { data, error } = await parse(c, patchBody);
    if (error) return error;
    if (!store.getDevice(id)) return c.json({ error: 'unknown device' }, 404);
    store.patchDevice(id, data);
    announceDevice(id);
    return c.json(withLive(store.getDevice(id)!));
  });

  const detail = (prompt: Prompt): PromptDetail => {
    const deliveries = store.listDeliveries(prompt.promptId);
    const clips = store.listClips({ promptId: prompt.promptId });
    return {
      ...prompt,
      deliveries,
      counts: {
        sent: deliveries.filter((d) => d.sentAt !== null).length,
        receivedBeforeShowAt: deliveries.filter((d) => d.receivedAt !== null && d.receivedAt <= prompt.showAt).length,
        late: clips.filter((x) => x.late).length,
        clips: clips.length,
        kept: clips.filter((x) => x.status === 'kept').length,
        rejected: clips.filter((x) => x.status === 'rejected').length,
      },
    };
  };

  api.post('/prompts', async (c) => {
    const { data, error } = await parse(c, promptBody);
    if (error) return error;
    const now = Date.now();
    const showAt = now + Math.round(data.leadSeconds * 1000);
    const prompt: Prompt = {
      promptId: crypto.randomUUID(),
      kind: data.kind,
      label: data.label,
      showAt,
      expiresAt: showAt + Math.round(data.expirySeconds * 1000),
      createdAt: now,
    };
    const targets = store
      .listTargets(data.deviceIds)
      .map((d) => ({ deviceId: d.id, plannedSendAt: now + d.simDelayMs }));
    store.insertPrompt(prompt, targets);
    hub.toPanels({ type: 'prompt', prompt });
    dispatcher.dispatch(prompt, targets);
    return c.json(detail(prompt), 201);
  });

  api.get('/prompts', (c) => c.json(store.listPrompts().map(detail)));

  api.get('/prompts/active', (c) => {
    const deviceId = c.req.query('deviceId');
    if (!deviceId) return c.json({ error: 'deviceId is required' }, 400);
    const prompt = store.activePrompt(deviceId, Date.now());
    const filmed = prompt ? store.hasClip(prompt.promptId, deviceId) : false;
    return c.json({ prompt, filmed } satisfies ActivePromptResponse);
  });

  api.get('/prompts/:id', (c) => {
    const prompt = store.getPrompt(c.req.param('id'));
    return prompt ? c.json(detail(prompt)) : c.json({ error: 'unknown prompt' }, 404);
  });

  api.post('/prompts/:id/ack', async (c) => {
    const promptId = c.req.param('id');
    const { data, error } = await parse(c, ackBody);
    if (error) return error;
    if (!store.getDelivery(promptId, data.deviceId)) return c.json({ error: 'not sent to this phone' }, 404);
    store.ack(promptId, data);
    hub.toPanels({ type: 'delivery', delivery: store.getDelivery(promptId, data.deviceId)! });
    return c.body(null, 204);
  });

  api.all('*', (c) => c.json({ error: 'not found' }, 404));
  app.route(API_PREFIX, api);

  app.get(
    WS_PATH,
    async (c, next) => {
      const { key: given, role, deviceId } = c.req.query();
      if (!open && given !== key) return c.text('bad key', 401);
      if (role !== 'panel' && !(role === 'phone' && deviceId)) return c.text('bad role', 400);
      await next();
    },
    upgradeWebSocket((c) => {
      const role = c.req.query('role');
      const deviceId = c.req.query('deviceId') ?? '';
      // Hono hands each event a fresh wrapper, so key on the Bun socket underneath.
      const raw = (ws: { raw?: unknown }) => ws.raw as Socket;
      if (role === 'panel') {
        return {
          onOpen: (_e, ws) => hub.addPanel(raw(ws)),
          onClose: (_e, ws) => hub.removePanel(raw(ws)),
        };
      }
      const seen = () => {
        store.touchDevice(deviceId, Date.now());
        announceDevice(deviceId);
      };
      return {
        onOpen: (_e, ws) => {
          hub.addPhone(deviceId, raw(ws));
          seen();
        },
        onMessage: (_e, ws) => {
          hub.heard(deviceId, raw(ws));
          seen();
        },
        onClose: (_e, ws) => {
          hub.removePhone(deviceId, raw(ws));
          seen();
        },
      };
    }),
  );

  if (webDir) {
    app.use('*', serveStatic({ root: webDir }));
    // Client-side routes such as /operator fall back to the page itself.
    app.get('*', serveStatic({ root: webDir, path: 'index.html' }));
  }

  return app;
}
