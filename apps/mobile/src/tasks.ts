// Top-level task definitions (Android FCM wake-up). See docs/tech-spec.md section 7.
// Runs even after the app was swiped away: show the native countdown, then ack.
import { AppState, Platform } from 'react-native';
import * as TaskManager from 'expo-task-manager';
import * as Notifications from 'expo-notifications';
import { API_PREFIX, KEY_HEADER, toServerTime } from '@pulse/shared';
import { PulseCountdown } from '../modules/pulse-countdown';
import { getState } from './state';

export const PUSH_TASK = 'pulse-push';

interface ParsedPrompt {
  promptId: string;
  label: string;
  showAtDevice: number;
  expiresAtDevice: number;
}

/** Finds the prompt fields in the task payload, whatever wrapper they come in. */
function parse(payload: unknown): ParsedPrompt | null {
  const candidates: unknown[] = [];
  const p = payload as Record<string, any> | null;
  if (!p) return null;
  const dataString = p.data?.dataString ?? p.dataString;
  if (typeof dataString === 'string') {
    try { candidates.push(JSON.parse(dataString)); } catch { /* not JSON */ }
  }
  candidates.push(p.data, p.notification?.data, p.notification?.request?.content?.data, p);
  for (const c of candidates) {
    const d = c as Record<string, unknown> | null | undefined;
    if (d && d.promptId && d.showAtDevice) {
      return {
        promptId: String(d.promptId),
        label: String(d.label ?? ''),
        showAtDevice: Number(d.showAtDevice),
        expiresAtDevice: Number(d.expiresAtDevice ?? Number(d.showAtDevice) + 600_000),
      };
    }
  }
  return null;
}

TaskManager.defineTask<Notifications.NotificationTaskPayload>(PUSH_TASK, async ({ data, error }) => {
  if (error) return;
  const prompt = parse(data);
  if (!prompt) return;
  if (Date.now() > prompt.expiresAtDevice) return;
  try {
    PulseCountdown?.showCountdown({ ...prompt, vibrate: AppState.currentState !== 'active' });
  } catch (e) {
    console.warn('showCountdown failed', e);
  }
  try {
    const s = getState();
    await fetch(`${s.settings.serverUrl.replace(/\/+$/, '')}${API_PREFIX}/prompts/${encodeURIComponent(prompt.promptId)}/ack`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', [KEY_HEADER]: s.settings.key },
      body: JSON.stringify({ deviceId: s.deviceId, type: 'received', at: toServerTime(Date.now(), s.clockOffsetMs) }),
    });
  } catch {
    // The ack is for the operator page only.
  }
});

if (Platform.OS === 'android') {
  Notifications.registerTaskAsync(PUSH_TASK).catch((e) => console.warn('registerTaskAsync failed', e));
}
