// Wires the store, the hub and the routes into a listening Bun server.
import { websocket } from 'hono/bun';
import { createApp } from './app';
import { openStore } from './db';
import { createHub, PING_EVERY_MS } from './hub';

export interface ServerOptions {
  port: number;
  key: string;
  dbPath: string;
  webDir: string | null;
}

export interface RunningServer {
  port: number;
  stop(): Promise<void>;
}

export function startServer({ port, key, dbPath, webDir }: ServerOptions): RunningServer {
  const store = openStore(dbPath);
  const hub = createHub();
  const app = createApp({ key, store, hub, webDir });
  const server = Bun.serve({ port, fetch: app.fetch, websocket });
  const pinger = setInterval(() => hub.ping(), PING_EVERY_MS);

  return {
    port: server.port!,
    async stop() {
      clearInterval(pinger);
      await server.stop(true);
      store.close();
    },
  };
}
