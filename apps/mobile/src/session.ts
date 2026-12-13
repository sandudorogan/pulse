// Connection to the server: clock sync, device record, WebSocket, prompts.
import { AppState, Platform } from 'react-native';
import { EventEmitter, requireOptionalNativeModule } from 'expo';
import { router } from 'expo-router';
import * as Haptics from 'expo-haptics';
import * as Notifications from 'expo-notifications';
import type { PromptMessage, ScheduleSlot, ServerToPhone } from '@pulse/shared';
import { ANDROID_CHANNEL_ID } from '@pulse/shared';
import { PhoneSocket, PulseApi, serverNow, syncClock, withDeviceTimes } from '@pulse/app-kit';
import { getState, setState } from './state';
import { prepareCountdown, cancelWaiting, updateCountdown } from '../widgets';
import { endSystemCountdown, startSystemCountdown } from './countdown';

export const api = new PulseApi(() => ({ baseUrl: getState().settings.serverUrl, key: getState().settings.key }));

export const scheduleEvents = new EventEmitter<{ schedule: (slots: ScheduleSlot[]) => void }>();

const backgroundPrompt = Platform.OS === 'ios'
  ? requireOptionalNativeModule<{ begin(): Promise<void>; finish(): Promise<void> }>('PulsePrompt')
  : null;

const socket = new PhoneSocket(
  () => ({ baseUrl: getState().settings.serverUrl, key: getState().settings.key }),
  () => getState().deviceId,
  (msg) => onSocketMessage(msg),
  (connected) => {
    setState({ connected });
    if (connected) void checkActivePrompt();
  },
);

/** The prompt id the Prompt screen shows right now, so we never stack two: each holds its own camera session. */
let openPromptId: string | null = null;
export function setOpenPrompt(id: string) { openPromptId = id; }
/** A Prompt screen leaving; a newer screen that replaced it keeps its claim. */
export function closeOpenPrompt(id: string) { if (openPromptId === id) openPromptId = null; }

function errorText(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

export async function resyncClock(): Promise<void> {
  const { offsetMs, bestRoundTripMs } = await syncClock(api);
  setState({ clockOffsetMs: offsetMs, bestRoundTripMs });
}

async function pushToken(): Promise<string | null> {
  if (Platform.OS !== 'android') return null;
  try {
    const t = await Notifications.getDevicePushTokenAsync();
    return typeof t.data === 'string' ? t.data : null;
  } catch (e) {
    console.warn('push token failed', e);
    return null;
  }
}

/** POST /devices with what the phone knows now. */
export async function registerDevice(withToken: boolean): Promise<void> {
  const s = getState();
  await api.upsertDevice({
    id: s.deviceId,
    platform: Platform.OS === 'ios' ? 'ios' : 'android',
    role: 'attendee',
    name: s.settings.deviceName,
    clockOffsetMs: s.clockOffsetMs,
    ...(withToken ? { pushToken: await pushToken() } : {}),
  });
  setState({ registered: true });
}

/** First launch and every start: clock, device record, socket. */
export async function connect(): Promise<void> {
  try {
    await resyncClock();
    const { joined, deviceId } = getState();
    await registerDevice(joined);
    // Joined is kept on the phone. A new server (or a wiped one) has never seen the join, and it only
    // prompts joined devices, so repeat it on every connect. The server's join is idempotent.
    if (joined) await api.join(deviceId);
    setState({ lastError: null });
  } catch (e) {
    setState({ lastError: errorText(e) });
  }
  socket.restart();
}

/** After the three permissions were granted. */
export async function joinFestival(): Promise<void> {
  await registerDevice(true);
  await api.join(getState().deviceId);
  setState({ joined: true });
}

export async function ensureAndroidChannel(): Promise<void> {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync(ANDROID_CHANNEL_ID, {
    name: 'Pulse prompts',
    importance: Notifications.AndroidImportance.HIGH,
    vibrationPattern: [0, 400, 200, 400],
    enableVibrate: true,
    lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
  });
}

function onSocketMessage(msg: ServerToPhone) {
  if (msg.type === 'schedule') scheduleEvents.emit('schedule', msg.slots);
  if (msg.type === 'prompt') handlePrompt(msg.prompt, 'ws');
}

/** A prompt reached the open app: native countdown, haptic, Prompt screen. */
export function handlePrompt(prompt: PromptMessage, via: 'ws' | 'active'): void {
  const s = getState();
  if (!s.joined) return;
  if (s.filmed.includes(prompt.promptId)) return;
  if (serverNow(s.clockOffsetMs) > prompt.expiresAt) return;
  const isNew = s.lastPrompt?.promptId !== prompt.promptId;
  setState({ lastPrompt: prompt });
  const open = AppState.currentState === 'active';
  if (isNew) {
    void ack(prompt.promptId, 'received');
    if (open) void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
    if (via === 'ws' && !open) {
      if (Platform.OS === 'ios') {
        void updateCountdown(withDeviceTimes(prompt, s.clockOffsetMs))
          .catch(() => false)
          .then(updated => {
            if (!updated) return Notifications.scheduleNotificationAsync({
              identifier: prompt.promptId,
              content: { title: prompt.label, body: 'Tap to film', sound: 'default' },
              trigger: null,
            });
          })
          .catch(e => console.warn('Prompt notification failed', e))
          .finally(() => backgroundPrompt?.finish());
      } else {
        startSystemCountdown(withDeviceTimes(prompt, s.clockOffsetMs), true);
      }
    }
  }
  // Keep the camera closed until Pulse is active.
  if (Platform.OS === 'ios' && !open) return;
  // Open the Prompt screen by itself once per prompt. Every reconnect and every return to the app
  // brings the prompt again; reopening it each time pushed the user to film over and over after they
  // had left it. After the first time it waits on the Pulse card and in the notification.
  if (s.autoOpened.includes(prompt.promptId)) return;
  if (Platform.OS === 'ios') {
    startSystemCountdown(withDeviceTimes(prompt, s.clockOffsetMs));
    if (!isNew) void Notifications.dismissNotificationAsync(prompt.promptId).catch(() => {});
  }
  setState({ autoOpened: [...s.autoOpened.slice(-49), prompt.promptId] });
  openPrompt(prompt.promptId);
}

/** Record route id for a clip filmed outside any prompt. */
export const RECORD_NOW = 'now';

export function openPrompt(promptId: string): void {
  if (openPromptId === promptId) return;
  const href = { pathname: '/prompt/[id]', params: { id: promptId } } as const;
  const replacing = openPromptId !== null;
  openPromptId = promptId; // claim it now: a second prompt can arrive before the screen mounts
  if (replacing) router.replace(href);
  else router.push(href);
}

export async function ack(promptId: string, type: 'received' | 'opened'): Promise<void> {
  if (promptId.startsWith('test-')) return;
  try {
    await api.ack(promptId, { deviceId: getState().deviceId, type, at: serverNow(getState().clockOffsetMs) });
  } catch (e) {
    console.warn('ack failed', type, errorText(e));
  }
}

/** GET /prompts/active: catches prompts missed while closed or disconnected. */
export async function checkActivePrompt(): Promise<void> {
  const s = getState();
  if (!s.joined) return;
  try {
    const res = await api.activePrompt(s.deviceId);
    if (res.prompt && !res.filmed) handlePrompt(res.prompt, 'active');
    // Back from the background with nothing left to film: drop the Live Activity it left behind.
    else if (Platform.OS === 'ios') endSystemCountdown();
  } catch (e) {
    setState({ lastError: errorText(e) });
  }
}

let started = false;
/** Called once from the root layout. */
export function startSession(): () => void {
  if (started) return () => {};
  started = true;
  void ensureAndroidChannel().catch(() => {});
  void connect();
  const sub = AppState.addEventListener('change', (st) => {
    if (Platform.OS === 'ios' && st === 'inactive' && getState().joined && socket.connected) prepareCountdown();
    if (st === 'background' && getState().joined && socket.connected) void backgroundPrompt?.begin();
    if (st === 'active') {
      if (Platform.OS === 'ios') cancelWaiting();
      socket.restart();
      void checkActivePrompt();
    }
  });
  return () => { sub.remove(); socket.stop(); started = false; };
}

/** New server address or key from the settings screen. */
export function reconnect(): Promise<void> {
  return connect();
}
