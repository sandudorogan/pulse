import {
  EXPIRY_SECONDS, LEAD_SECONDS, type PromptMessage, toDeviceTime, toServerTime, URL_SCHEME,
} from '@pulse/shared';
import { Platform } from 'react-native';

const PulseCountdown: typeof import('./PulseCountdown').default | null =
  Platform.OS === 'ios' ? require('./PulseCountdown').default : null;

export function startPulseCountdown(prompt: PromptMessage, clockOffsetMs: number): boolean {
  if (!PulseCountdown) return false;

  const { promptId, label, showAt, expiresAt } = prompt;
  const props = {
    promptId,
    label,
    showAtDevice: toDeviceTime(showAt, clockOffsetMs),
    expiresAtDevice: toDeviceTime(expiresAt, clockOffsetMs),
  };
  try {
    PulseCountdown.start(props, `${URL_SCHEME}://prompt/${promptId}`);
    return true;
  } catch {
    return false;
  }
}

export function endPulseCountdowns(): void {
  if (!PulseCountdown) return;
  for (const activity of PulseCountdown.getInstances()) void activity.end('immediate');
}

export function startTestCountdown(clockOffsetMs = 0): boolean {
  const showAt = toServerTime(Date.now(), clockOffsetMs) + LEAD_SECONDS * 1000;
  return startPulseCountdown({
    promptId: 'test',
    kind: 'random',
    label: 'Test countdown',
    showAt,
    expiresAt: showAt + EXPIRY_SECONDS * 1000,
  }, clockOffsetMs);
}
