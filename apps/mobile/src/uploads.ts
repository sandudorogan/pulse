// Upload queue kept on disk (tech spec 6, Upload queue). Runs while the app is open.
import { useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import { Directory, File, Paths } from 'expo-file-system';
import type { ClipUploadFields } from '@pulse/shared';
import { ApiError } from '@pulse/app-kit';
import { api } from './session';
import { getState } from './state';
import { readJsonArray, writeJson } from './storage';

/** failed: will retry. rejected: the server said no (4xx), so it never retries on its own. */
export type UploadState = 'waiting' | 'uploading' | 'done' | 'failed' | 'rejected';

export interface QueuedClip {
  id: string;
  promptId: string;
  label: string;
  fileUri: string;
  recordedAt: number;
  durationMs: number;
  late: boolean;
  attempts: number;
  nextTryAt: number;
  state: UploadState;
  error: string | null;
}

const FILE = 'pulse-clips.json';
const BACKOFF_S = [2, 5, 15, 30];

let clips: QueuedClip[] = readJsonArray<QueuedClip>(FILE).map((c) => ({
  ...c,
  // iOS can move the app's documents directory during an update.
  fileUri: c.fileUri.endsWith('/clips/' + c.id + '.mp4')
    ? new File(Paths.document, 'clips', c.id + '.mp4').uri : c.fileUri,
  state: c.state === 'uploading' ? 'waiting' : c.state,
}));
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setTimeout> | null = null;
let running = false;

function save() {
  writeJson(FILE, clips);
  listeners.forEach((l) => l());
}

function update(id: string, patch: Partial<QueuedClip>) {
  clips = clips.map((c) => (c.id === id ? { ...c, ...patch } : c));
  save();
}

export function useClips(): QueuedClip[] {
  return useSyncExternalStore(
    (l) => { listeners.add(l); return () => listeners.delete(l); },
    () => clips,
  );
}

/** Moves the recording into documents/clips/<id>.mp4 and queues it. */
export function addClip(input: Omit<QueuedClip, 'fileUri' | 'attempts' | 'nextTryAt' | 'state' | 'error'> & { tempUri: string }): void {
  const dir = new Directory(Paths.document, 'clips');
  if (!dir.exists) dir.create();
  const src = new File(input.tempUri);
  const dest = new File(dir, `${input.id}.mp4`);
  let fileUri = input.tempUri;
  try {
    src.move(dest);
    fileUri = dest.uri;
  } catch (e) {
    console.warn('move clip failed, uploading from cache', e);
  }
  const { tempUri, ...rest } = input;
  clips = [{ ...rest, fileUri, attempts: 0, nextTryAt: 0, state: 'waiting', error: null }, ...clips];
  save();
  void runQueue();
}

export async function runQueue(): Promise<void> {
  if (running) return;
  running = true;
  try {
    for (;;) {
      const now = Date.now();
      const next = clips.find((c) => (c.state === 'waiting' || c.state === 'failed') && c.nextTryAt <= now);
      if (!next) break;
      await uploadOne(next);
    }
  } finally {
    running = false;
    schedule();
  }
}

async function uploadOne(c: QueuedClip) {
  update(c.id, { state: 'uploading' });
  const fields: ClipUploadFields = {
    id: c.id,
    promptId: c.promptId.startsWith('test-') ? '' : c.promptId,
    deviceId: getState().deviceId,
    recordedAt: String(c.recordedAt),
    durationMs: String(c.durationMs),
  };
  try {
    await api.uploadClip(fields, new File(c.fileUri));
    update(c.id, { state: 'done', error: null, attempts: c.attempts + 1 });
  } catch (e) {
    const attempts = c.attempts + 1;
    const message = e instanceof Error ? e.message : String(e);
    // 4xx (unknown prompt, bad fields): retrying sends the same request again. 408 and 429 are worth a retry.
    if (e instanceof ApiError && e.status >= 400 && e.status < 500 && e.status !== 408 && e.status !== 429) {
      update(c.id, { state: 'rejected', attempts, error: message });
      return;
    }
    const wait = BACKOFF_S[attempts - 1] ?? 60;
    update(c.id, {
      state: 'failed',
      attempts,
      nextTryAt: Date.now() + wait * 1000,
      error: message,
    });
  }
}

function schedule() {
  if (timer) { clearTimeout(timer); timer = null; }
  const pending = clips.filter((c) => c.state === 'waiting' || c.state === 'failed');
  if (pending.length === 0) return;
  const soonest = Math.min(...pending.map((c) => c.nextTryAt));
  timer = setTimeout(() => { timer = null; void runQueue(); }, Math.max(500, soonest - Date.now()));
}

export function retryNow(id: string) {
  update(id, { nextTryAt: 0, state: 'waiting' });
  void runQueue();
}

let started = false;
export function startUploads(): void {
  if (started) return;
  started = true;
  for (const clip of clips) {
    if (clip.state === 'rejected' && clip.promptId.startsWith('test-') && clip.error?.includes('unknown prompt or device')) {
      update(clip.id, { promptId: '', state: 'waiting', nextTryAt: 0, error: null });
    }
  }
  void runQueue();
  AppState.addEventListener('change', (s) => { if (s === 'active') void runQueue(); });
}
