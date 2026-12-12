// Fills a running server with a mock night: schedule, stage feed and phone clips cut from free
// Mixkit stock video, fetched when the script runs. Run it inside the container:
//   docker compose -f apps/server/compose.yaml exec server bun apps/server/src/demoSeed.ts
import { mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const base = `http://localhost:${process.env.PORT || 8787}/api`;
const headers = { 'x-pulse-key': process.env.PULSE_KEY ?? '' };
const work = join(tmpdir(), 'pulse-demo');
mkdirSync(work, { recursive: true });

const send = async (path: string, body: unknown): Promise<any> => {
  const json = !(body instanceof FormData);
  const res = await fetch(base + path, {
    method: 'POST',
    headers: json ? { ...headers, 'content-type': 'application/json' } : headers,
    body: json ? JSON.stringify(body) : body,
  });
  if (!res.ok) throw new Error(`${path} answered ${res.status}`);
  return res.json();
};

const upload = (path: string, fields: Record<string, string | number>, file: string) => {
  const form = new FormData();
  for (const [name, value] of Object.entries(fields)) form.append(name, String(value));
  form.append('file', Bun.file(file), 'take.mp4');
  return send(path, form);
};

const run = (...args: string[]) => {
  const done = Bun.spawnSync(args);
  if (done.exitCode !== 0) throw new Error(`${args[0]} failed: ${done.stderr.toString().slice(-300)}`);
  return done.stdout.toString();
};
const ffmpeg = (...args: string[]) => run('ffmpeg', '-v', 'error', '-y', ...args);
const millis = (file: string) =>
  Math.round(1000 * Number(run('ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file)));
const H264 = ['-c:v', 'libx264', '-preset', 'veryfast', '-pix_fmt', 'yuv420p'];

/** A 720p Mixkit video, kept between runs. */
async function stock(id: number): Promise<string> {
  const file = join(work, `${id}.mp4`);
  if (await Bun.file(file).exists()) return file;
  const res = await fetch(`https://assets.mixkit.co/videos/${id}/${id}-720.mp4`);
  if (!res.ok) throw new Error(`Mixkit answered ${res.status} for ${id}`);
  await Bun.write(file, await res.arrayBuffer());
  return file;
}

if (((await (await fetch(`${base}/clips`, { headers })).json()) as unknown[]).length) {
  console.log('This server already has clips; nothing loaded.');
  process.exit(0);
}

const at = (minutes: number) =>
  new Date(Math.max(new Date().setHours(0, 0, 0, 0), Date.now() + minutes * 60_000)).toTimeString().slice(0, 5);
const slot = (stage: string, artist: string, from: number, to: number) =>
  ({ stage, artist, startsAt: at(from), endsAt: at(to), endGuessed: false });
await send('/schedule/import', {
  night: new Date().toLocaleDateString('en-CA'),
  slots: [
    slot('Main Stage', 'Opening DJ', -9, -4), slot('Main Stage', 'The Paper Lanterns', -3, 3),
    slot('Main Stage', 'Headliner', 4, 9), slot('Secondary Stage', 'North Quay', -7, -1),
    slot('Secondary Stage', 'Velvet Static', 0, 7),
  ],
});

await send('/devices', { id: 'demo-camera', platform: 'ios', role: 'master', name: 'Stage camera', clockOffsetMs: 0 });
// Clips need an owner. It is never enrolled, so a prompt is not sent to it.
await send('/devices', { id: 'demo-footage', platform: 'android', role: 'attendee', name: 'Sample footage', clockOffsetMs: 0 });
const prompt = await send('/prompts', { kind: 'key', label: 'Main Stage', leadSeconds: 5, expirySeconds: 1, deviceIds: [] });

console.log('Fetching footage…');
const list: string[] = [];
for (const [i, id] of [4188, 481, 486, 478, 4187, 482, 485, 4026].entries()) {
  const part = join(work, `part${i}.mp4`);
  ffmpeg('-i', await stock(id), '-an', '-vf', 'scale=1280:720:force_original_aspect_ratio=increase,crop=1280:720,fps=30', ...H264, part);
  list.push(`file '${part}'`);
}
await Bun.write(join(work, 'list.txt'), list.join('\n'));
ffmpeg('-f', 'concat', '-safe', '0', '-i', join(work, 'list.txt'), '-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=stereo',
  '-shortest', ...H264, '-force_key_frames', 'expr:gte(t,n_forced*6)', '-c:a', 'aac',
  '-f', 'segment', '-segment_time', '6', '-reset_timestamps', '1', join(work, 'seg%03d.mov'));

for (let i = 0; ; i++) {
  const part = join(work, `seg${String(i).padStart(3, '0')}.mov`);
  if (!(await Bun.file(part).exists())) break;
  await upload('/segments', { deviceId: 'demo-camera', seq: i + 1, startedAt: prompt.showAt - 80_000 + i * 6000, durationMs: millis(part) }, part);
}

// [video, start, seconds]; null is a black take, to show a rejection.
const takes: ([number, number, number] | null)[] = [
  [4269, 0, 7], [481, 8, 8], [4185, 0, 5], [482, 3, 9], null, [4186, 0, 3.9], [485, 1, 8], [4188, 9, 10],
];
for (const [i, take] of takes.entries()) {
  const file = join(work, `take${i}.mp4`);
  if (take) {
    const [id, start, seconds] = take;
    ffmpeg('-ss', String(start), '-t', String(seconds), '-i', await stock(id), '-an', '-vf', 'crop=ih*9/16:ih,scale=720:1280,fps=30', ...H264, file);
  } else {
    ffmpeg('-f', 'lavfi', '-i', 'color=black:s=720x1280:r=30:d=6', ...H264, file);
  }
  await upload('/clips', { id: `demo-take-${i + 1}`, promptId: prompt.promptId, deviceId: 'demo-footage', recordedAt: prompt.showAt + i * 1100, durationMs: millis(file) }, file);
}
console.log('Loaded a stage feed and 8 clips.');
