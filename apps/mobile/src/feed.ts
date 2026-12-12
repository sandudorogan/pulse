// Everyone's clips from the server, for the Home timeline (tech spec 6). The phone's own clips
// come from the upload queue instead, because those have a local file and an upload state.
import { useEffect, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import type { Clip } from '@pulse/shared';
import { api } from './session';
import { getState } from './state';
import { readJsonArray, writeJson } from './storage';

export interface FeedClip {
  id: string;
  deviceId: string;
  /** The device name the author set in settings. */
  author: string;
  recordedAt: number;
  durationMs: number;
  late: boolean;
  /** Absolute URLs; load them with api.headers(). */
  videoUrl: string;
  thumbUrl: string | null;
}

const FILE = 'pulse-feed.json';
const REFRESH_MS = 15_000;

let feed: FeedClip[] = readJsonArray<FeedClip>(FILE);
const listeners = new Set<() => void>();
let users = 0;
let timer: ReturnType<typeof setInterval> | null = null;

function set(next: FeedClip[]) {
  feed = next;
  writeJson(FILE, feed);
  listeners.forEach((l) => l());
}

let request = 0;
let server = getState().settings.serverUrl;
export async function refreshFeed(): Promise<void> {
  const current = ++request;
  // After a server switch the old list belongs to another server.
  if (getState().settings.serverUrl !== server) {
    server = getState().settings.serverUrl;
    set([]);
  }
  try {
    const [clips, devices] = await Promise.all([api.clips(), api.devices()]);
    if (current !== request) return;
    const names = new Map(devices.map((d) => [d.id, d.name]));
    set(
      clips
        // Junk the server's check threw out stays off everyone's timeline.
        .filter((c: Clip) => c.status !== 'rejected')
        .map((c: Clip) => ({
          id: c.id,
          deviceId: c.deviceId,
          author: names.get(c.deviceId) || 'Someone',
          recordedAt: c.recordedAt,
          durationMs: c.durationMs,
          late: c.late,
          videoUrl: api.fileUrl(c.fileUrl),
          thumbUrl: c.thumbUrl ? api.fileUrl(c.thumbUrl) : null,
        })),
    );
  } catch {
    // Offline or a wrong key: keep the last list.
  }
}

/** Clips from other phones. Refreshes every 15 s while a screen uses it. */
export function useFeed(): FeedClip[] {
  useEffect(() => {
    users++;
    if (users === 1) {
      void refreshFeed();
      timer = setInterval(refreshFeed, REFRESH_MS);
    }
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') void refreshFeed(); });
    return () => {
      sub.remove();
      users--;
      if (users === 0 && timer) { clearInterval(timer); timer = null; }
    };
  }, []);
  const all = useSyncExternalStore(
    (l) => { listeners.add(l); return () => listeners.delete(l); },
    () => feed,
  );
  const me = getState().deviceId;
  return all.filter((c) => c.deviceId !== me);
}

export function feedClip(id: string): FeedClip | undefined {
  return feed.find((c) => c.id === id);
}
