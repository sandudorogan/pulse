// Prints a QR code that points a phone running Pulse at a server:
//   node apps/mobile/scripts/connect-qr.mjs https://pulse.example.com <key> [name]
// The code carries the key, so show it only to the team. It also writes an SVG to the system
// temp folder, never into the repo. Do not paste the key into an online QR generator.
import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

const [server, key, name] = process.argv.slice(2);
if (!server || !key) {
  console.error('Usage: node apps/mobile/scripts/connect-qr.mjs <server url> <key> [name]');
  process.exit(1);
}

// toqr ships with the Expo CLI, so nothing new to install.
const fromExpo = createRequire(createRequire(import.meta.url).resolve('expo/package.json'));
const fromCli = createRequire(join(dirname(fromExpo.resolve('@expo/cli/package.json')), 'x.js'));
const { toQR } = fromCli('toqr');

const params = new URLSearchParams({ server: server.replace(/\/+$/, ''), key });
if (name) params.set('name', name);
const link = `pulse://connect?${params}`;

const cells = toQR(link);
const size = Math.sqrt(cells.length);
const dark = (x, y) => x >= 0 && y >= 0 && x < size && y < size && cells[y * size + x] === 1;

// Terminal: two rows per line, with a quiet zone of two cells.
const lines = [];
for (let y = -2; y < size + 2; y += 2) {
  let line = '';
  for (let x = -2; x < size + 2; x++) {
    const top = dark(x, y);
    const bottom = dark(x, y + 1);
    line += top && bottom ? ' ' : top ? '▄' : bottom ? '▀' : '█';
  }
  lines.push(line);
}
console.log(lines.join('\n'));

const scale = 10;
const quiet = 4;
const full = (size + quiet * 2) * scale;
let rects = '';
for (let y = 0; y < size; y++)
  for (let x = 0; x < size; x++)
    if (dark(x, y)) rects += `<rect x="${(x + quiet) * scale}" y="${(y + quiet) * scale}" width="${scale}" height="${scale}"/>`;
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${full}" height="${full}" viewBox="0 0 ${full} ${full}"><rect width="100%" height="100%" fill="#fff"/><g fill="#000">${rects}</g></svg>`;
const file = join(tmpdir(), 'pulse-connect-qr.svg');
writeFileSync(file, svg);
console.log(`\nScan with the phone camera, or open ${file} and scan from the screen.`);
console.log(`Server: ${new URL(server).host}${name ? ` · name: ${name}` : ''}`);
