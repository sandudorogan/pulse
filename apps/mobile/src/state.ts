// App state: one store, persisted to disk, read with useStore().
import { useSyncExternalStore } from 'react';
import { Platform } from 'react-native';
import type { PromptMessage } from '@pulse/shared';
import { randomId } from '@pulse/app-kit';
import { readJson, writeJson } from './storage';

export interface Settings {
  serverUrl: string;
  key: string;
  deviceName: string;
  keepAwake: boolean;
  groupVideosByEvent: boolean;
}

export interface Persisted {
  deviceId: string;
  settings: Settings;
  clockOffsetMs: number;
  joined: boolean;
  registered: boolean;
  /** Prompt ids this phone already filmed. */
  filmed: string[];
  /** Prompt ids whose Prompt screen already opened by itself: it never opens on its own again. */
  autoOpened: string[];
  lastPrompt: PromptMessage | null;
}

export interface Live {
  connected: boolean;
  lastError: string | null;
  bestRoundTripMs: number | null;
}

export type AppState = Persisted & Live;

const FILE = 'pulse-state.json';

const defaults: Persisted = {
  deviceId: '',
  settings: {
    // Over USB: `adb reverse tcp:8787 tcp:8787` makes this the dev server.
    // On the day: the tunnel address, typed in the hidden settings screen.
    serverUrl: 'http://localhost:8787',
    key: 'dev',
    deviceName: `${Platform.OS}-${Math.random().toString(36).slice(2, 6)}`,
    keepAwake: true,
    groupVideosByEvent: true,
  },
  clockOffsetMs: 0,
  joined: false,
  registered: false,
  filmed: [],
  autoOpened: [],
  lastPrompt: null,
};

function load(): AppState {
  const p = readJson<Persisted>(FILE, defaults);
  p.settings = { ...defaults.settings, ...p.settings };
  p.autoOpened ??= [];
  if (!p.deviceId) p.deviceId = randomId();
  return { ...p, connected: false, lastError: null, bestRoundTripMs: null };
}

let state: AppState = load();
writeJson(FILE, persisted(state));
const listeners = new Set<() => void>();

function persisted(s: AppState): Persisted {
  const { connected, lastError, bestRoundTripMs, ...rest } = s;
  return rest;
}

export function getState(): AppState {
  return state;
}

export function setState(patch: Partial<AppState>): void {
  state = { ...state, ...patch };
  const live: (keyof Live)[] = ['connected', 'lastError', 'bestRoundTripMs'];
  if (Object.keys(patch).some((k) => !live.includes(k as keyof Live))) writeJson(FILE, persisted(state));
  listeners.forEach((l) => l());
}

export function setSettings(patch: Partial<Settings>): void {
  setState({ settings: { ...state.settings, ...patch } });
}

export function markFilmed(promptId: string): void {
  if (!state.filmed.includes(promptId)) setState({ filmed: [...state.filmed, promptId] });
}

export function subscribe(l: () => void): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function useStore<T>(select: (s: AppState) => T): T {
  return useSyncExternalStore(subscribe, () => select(state));
}
