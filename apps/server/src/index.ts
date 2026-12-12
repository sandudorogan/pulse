// Entry point. Run from the repo root so Bun picks up .env:
//   bun apps/server/src/index.ts
import { existsSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { startServer } from './server';

const repoRoot = resolve(import.meta.dir, '../../..');

const key = process.env.PULSE_KEY;
if (!key) {
  console.error('PULSE_KEY is not set. Copy .env.example to .env in the repo root and fill it in.');
  process.exit(1);
}

const dataDir = resolve(repoRoot, process.env.DATA_DIR || 'data');
mkdirSync(dataDir, { recursive: true });

const webDir = resolve(repoRoot, 'apps/web/dist');
const hasWeb = existsSync(resolve(webDir, 'index.html'));

const server = startServer({
  port: Number(process.env.PORT) || 8787,
  key,
  dbPath: resolve(dataDir, 'pulse.sqlite'),
  webDir: hasWeb ? webDir : null,
});

console.log(`Pulse server on http://localhost:${server.port}`);
console.log(
  hasWeb
    ? `Operator panel: http://localhost:${server.port}/operator`
    : 'Web app not built. Run: bun run --filter @pulse/web build',
);
