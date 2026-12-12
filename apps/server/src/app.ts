// HTTP routes and the WebSocket endpoint. Contract: packages/shared/src/api.ts.
import {
  API_PREFIX, EXPIRY_SECONDS, KEY_HEADER, LEAD_SECONDS, LEAD_SECONDS_MAX, LEAD_SECONDS_MIN,
  WS_PATH,
  type ActivePromptResponse, type Device, type Prompt, type PromptDetail, type TimeResponse,
} from '@pulse/shared';
import { Hono, type Context } from 'hono';
import { serveStatic, upgradeWebSocket } from 'hono/bun';
import { z } from 'zod';
import type { Store, StoredDevice } from './db';
import type { Hub, Socket } from './hub';

const deviceBody = z.object({
  id: z.string().min(1).max(100),
  platform: z.enum(['android', 'ios']),
  role: z.enum(['attendee', 'master']),
  name: z.string().min(1).max(100),
  pushToken: z.string().max(4096).nullish(),
  clockOffsetMs: z.number(),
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
  store: Store;
  hub: Hub;
  /** Built web app to serve, or null for the API alone. */
  webDir: string | null;
}

export function createApp({ key, store, hub, webDir }: AppOptions) {
  const app = new Hono();

  const withLive = (d: StoredDevice): Device => ({ ...d, connected: hub.isConnected(d.id) });
  const announceDevice = (id: string) => {
    const d = store.getDevice(id);
    if (d) hub.toPanels({ type: 'device', device: withLive(d) });
  };

  const api = new Hono();
  api.use(async (c, next) => {
    if (c.req.header(KEY_HEADER) !== key) return c.json({ error: 'bad key' }, 401);
    await next();
  });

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
    const targets = store.listTargets(data.deviceIds);
    store.insertPrompt(prompt, targets.map((d) => d.id));

    const { createdAt: _createdAt, ...message } = prompt;
    let sent = 0;
    for (const target of targets) {
      if (!hub.toPhone(target.id, { type: 'prompt', prompt: message })) continue;
      store.markSent(prompt.promptId, target.id, Date.now());
      sent++;
    }
    hub.toPanels({ type: 'prompt', prompt });
    const deliveries = store.listDeliveries(prompt.promptId);
    for (const delivery of deliveries) hub.toPanels({ type: 'delivery', delivery });

    return c.json(
      {
        ...prompt,
        deliveries,
        counts: { sent, receivedBeforeShowAt: 0, late: 0, clips: 0, kept: 0, rejected: 0 },
      } satisfies PromptDetail,
      201,
    );
  });

  api.get('/prompts/active', (c) => {
    const deviceId = c.req.query('deviceId');
    if (!deviceId) return c.json({ error: 'deviceId is required' }, 400);
    // "filmed" stays false until clip upload exists.
    return c.json(
      { prompt: store.activePrompt(deviceId, Date.now()), filmed: false } satisfies ActivePromptResponse,
    );
  });

  api.all('*', (c) => c.json({ error: 'not found' }, 404));
  app.route(API_PREFIX, api);

  app.get(
    WS_PATH,
    async (c, next) => {
      const { key: given, role, deviceId } = c.req.query();
      if (given !== key) return c.text('bad key', 401);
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
