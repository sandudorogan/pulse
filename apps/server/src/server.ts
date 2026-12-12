// Wires the store, the hub and the routes into a listening Bun server.
import { websocket } from 'hono/bun';
import { createApp } from './app';
import { openStore } from './db';
import { createDispatcher } from './dispatch';
import type { PushSender } from './fcm';
import { createHub, PING_EVERY_MS } from './hub';

export interface ServerOptions {
  port: number;
  key: string;
  dbPath: string;
  dataDir: string;
  webDir: string | null;
  /** Android push, or null for WebSocket delivery only. */
  push?: PushSender | null;
}

export interface RunningServer {
  port: number;
  stop(): Promise<void>;
}

export function startServer({ port, key, dbPath, dataDir, webDir, push = null }: ServerOptions): RunningServer {
  const store = openStore(dbPath);
  const hub = createHub();
  const dispatcher = createDispatcher(store, hub, push);
  const app = createApp({ key, store, hub, dispatcher, dataDir, webDir });
  const server = Bun.serve({ port, fetch: app.fetch, websocket });
  const pinger = setInterval(() => hub.ping(), PING_EVERY_MS);

  return {
    port: server.port!,
    async stop() {
      clearInterval(pinger);
      dispatcher.stop();
      await server.stop(true);
      store.close();
    },
  };
}
