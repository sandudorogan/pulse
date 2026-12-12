import { sleep } from 'bun';
import { expect, mock, test } from 'bun:test';

const files = new Map();
const uploads = [];
const responses = [503, 422, 201, 201];

class File {
  constructor(folder, name) { this.name = name ?? folder; }
  get exists() { return files.has(this.name); }
  textSync() { return files.get(this.name); }
  writeSync(value) { files.set(this.name, value); }
  delete() { files.delete(this.name); }
  moveSync(file) { this.rename(file.name); }
  rename(name) {
    this.delete();
    this.name = name;
    files.set(name, '');
  }
  async upload(url, { parameters }) {
    uploads.push([url, parameters.seq, parameters.startedAt]);
    return { status: responses.shift() };
  }
}

class Directory {
  create() {}
  list() { return Array.from(files.keys(), name => new File(name)); }
}

mock.module('expo-file-system', () => ({ File, Directory, Paths: {}, UploadType: {} }));
const { openQueue } = await import('../src/lib/segments');

test('retry, skip an unreadable recording and resume with the original capture times', async () => {
  const settings = { server: 'http://mac', key: 'key' };
  const url = settings.server + '/api/segments';
  const queue = openQueue('phone', () => {});
  queue.connect(settings);
  queue.save('a.mov', 1000, 2000);
  queue.save('b.mov', 9000, 2000);
  await sleep(0);
  expect(queue.status().link).toBe('Mac · retrying');
  queue.connect();
  const resumed = openQueue('phone', () => {});
  resumed.connect(settings);
  await sleep(0);
  expect(files.has('1-1000-2000.mov.rejected')).toBe(true);
  expect(resumed.status()).toMatchObject({ sent: 1, skipped: 1, recorded: 2 });

  const next = openQueue('phone', () => {});
  next.connect(settings);
  next.save('c.mov', 60000, 2000);
  await sleep(0);
  expect(uploads).toEqual([
    [url, '1', '1000'], [url, '1', '1000'], [url, '2', '9000'], [url, '3', '60000'],
  ]);
});
