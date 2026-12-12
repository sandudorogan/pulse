// Entry point. Run from the repo root so Bun picks up .env:
//   bun apps/server/src/index.ts
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createFcmSender } from './fcm';
import { startServer } from './server';
import { createDeepInfraVision } from './vision';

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

const accountFile = process.env.FCM_SERVICE_ACCOUNT;
const push = accountFile
  ? createFcmSender(JSON.parse(readFileSync(resolve(repoRoot, accountFile), 'utf8')))
  : null;

const apiKey = process.env.DEEPINFRA_API_KEY;
const vision = apiKey ? createDeepInfraVision(apiKey) : null;

const server = startServer({
  push,
  vision,
  port: Number(process.env.PORT) || 8787,
  key,
  dbPath: resolve(dataDir, 'pulse.sqlite'),
  dataDir,
  webDir: hasWeb ? webDir : null,
});

console.log(`Pulse server on http://localhost:${server.port}`);
console.log(push ? 'Android push: on' : 'Android push: off (FCM_SERVICE_ACCOUNT is not set)');
console.log(vision ? 'AI clip check: on' : 'AI clip check: off (DEEPINFRA_API_KEY is not set)');
console.log(
  hasWeb
    ? `Operator panel: http://localhost:${server.port}/operator`
    : 'Web app not built. Run: bun run --filter @pulse/web build',
);
