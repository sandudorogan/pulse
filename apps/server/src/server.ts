// Wires the store, the hub and the routes into a listening Bun server.
import { websocket } from 'hono/bun';
import { createApp } from './app';
import { createClipChecker } from './clipCheck';
import { openStore } from './db';
import { createDispatcher } from './dispatch';
import type { PushSender } from './fcm';
import { createHub, PING_EVERY_MS } from './hub';
import type { Vision } from './vision';

export interface ServerOptions {
  port: number;
  key: string;
  dbPath: string;
  dataDir: string;
  webDir: string | null;
  /** Android push, or null for WebSocket delivery only. */
  push?: PushSender | null;
  /** AI clip check, or null for the ffmpeg checks only. */
  vision?: Vision | null;
  /** Wait before a failed clip check is tried again. */
  retryDelayMs?: number;
}

export interface RunningServer {
  port: number;
  stop(): Promise<void>;
}

export function startServer(options: ServerOptions): RunningServer {
  const { port, key, dbPath, dataDir, webDir, push = null, vision = null, retryDelayMs } = options;
  const store = openStore(dbPath);
  const hub = createHub();
  const dispatcher = createDispatcher(store, hub, push);
  const checker = createClipChecker({ store, hub, dataDir, vision, retryDelayMs });
  const app = createApp({ key, store, hub, dispatcher, checker, dataDir, webDir });
  // Stage videos uploaded from the editor are whole recordings, larger than Bun's 128 MB default.
  const server = Bun.serve({ port, fetch: app.fetch, websocket, maxRequestBodySize: 2 * 1024 ** 3 });
  const pinger = setInterval(() => hub.ping(), PING_EVERY_MS);
  checker.start();

  return {
    port: server.port!,
    async stop() {
      clearInterval(pinger);
      dispatcher.stop();
      await server.stop(true);
      await checker.stop();
      store.close();
    },
  };
}
