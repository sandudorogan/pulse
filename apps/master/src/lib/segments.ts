import type { SegmentUploadFields } from '@pulse/shared';
import { Directory, File, Paths, UploadType } from 'expo-file-system';
import { endpoint, type Settings } from './api';

const delays = [2, 5, 15, 30, 60];

function fields(file: File, deviceId: string): SegmentUploadFields {
  const [seq, startedAt, durationMs] = file.name.split('.')[0].split('-');
  return { deviceId, seq, startedAt, durationMs };
}

export function openQueue(deviceId: string, update: () => void) {
  const folder = new Directory(Paths.document, deviceId);
  folder.create({ idempotent: true });
  const checkpoint = new File(folder, 'sent');
  let completed = checkpoint.exists ? Number(checkpoint.textSync()) : 0;
  const entries = folder.list();
  const rejected = entries.filter(entry => entry.name.endsWith('.rejected'));
  let skipped = rejected.length;
  for (const file of rejected) completed = Math.max(completed, Number(file.name.split('-')[0]));
  const pending = entries
    .filter((entry): entry is File => entry instanceof File && entry.name.endsWith('.mov'))
    .sort((a, b) => Number(fields(a, deviceId).seq) - Number(fields(b, deviceId).seq));
  while (pending.length && Number(fields(pending[0], deviceId).seq) <= completed) pending.shift()!.delete();

  let target: ReturnType<typeof endpoint> | undefined;
  let uploading = false;
  let failures = 0;
  let retry: ReturnType<typeof setTimeout> | undefined;

  async function drain() {
    if (!target || uploading || retry || !pending.length) return;
    uploading = true;
    update();
    try {
      while (pending.length && target) {
        const file = pending[0];
        const parameters = fields(file, deviceId);
        const result = await file.upload(target.url, {
          headers: target.headers, httpMethod: 'POST', uploadType: UploadType.MULTIPART,
          fieldName: 'file', mimeType: 'video/quicktime', parameters: { ...parameters },
        });
        if (result.status === 422) {
          // Keep the unreadable recording without blocking later uploads.
          file.rename(file.name + '.rejected');
          skipped++;
        } else {
          if (result.status < 200 || result.status >= 300) throw new Error();
          checkpoint.writeSync(parameters.seq);
          file.delete();
        }
        pending.shift();
        completed = Number(parameters.seq);
        failures = 0;
        update();
      }
    } catch {
      const seconds = delays[Math.min(failures++, delays.length - 1)];
      retry = setTimeout(() => {
        retry = undefined;
        void drain();
      }, seconds * 1000);
    } finally {
      uploading = false;
      update();
    }
  }

  return {
    connect(settings?: Settings) {
      target = settings && endpoint(settings, '/segments');
      clearTimeout(retry);
      retry = undefined;
      void drain();
    },
    save(uri: string, startedAt: number, durationMs: number) {
      const seq = completed + pending.length + 1;
      const file = new File(folder, `${seq}-${startedAt}-${durationMs}.mov`);
      new File(uri).moveSync(file);
      pending.push(file);
      update();
      void drain();
    },
    status() {
      const sent = completed - skipped;
      const link = retry ? 'Mac · retrying' : uploading ? 'Sending to Mac' : sent ? 'Mac · delivered' : 'Mac · ready';
      return { sent, skipped, recorded: completed + pending.length, link };
    },
  };
}

export type Queue = ReturnType<typeof openQueue>;
