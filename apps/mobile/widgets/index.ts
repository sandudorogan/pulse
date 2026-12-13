import { type PromptForDevice, URL_SCHEME } from '@pulse/shared';
import { Platform } from 'react-native';

const PulseCountdown: typeof import('./PulseCountdown').default | null =
  Platform.OS === 'ios' ? require('./PulseCountdown').default : null;

/** The prompt the running activity counts down to; null after a relaunch. */
let current: string | null = null;

let waiting: string | null = null;

export function prepareCountdown() {
  if (!PulseCountdown || PulseCountdown.getInstances().length) return;
  try {
    waiting = PulseCountdown.start({ waiting: true }, undefined, new Date(Date.now() + 22_000)).getId();
  } catch (e) {
    console.warn('Live Activity unavailable', e);
  }
}

export function cancelWaiting() {
  if (!waiting) return;
  const activity = PulseCountdown?.getInstances().find(a => a.getId() === waiting);
  waiting = null;
  void activity?.end('immediate').catch(e => console.warn('Live Activity end failed', e));
}

export async function updateCountdown({ promptId, label, showAtDevice, expiresAtDevice }: PromptForDevice) {
  const activity = PulseCountdown?.getInstances().find(a => a.getId() === waiting);
  if (!activity) return false;
  waiting = null;
  await activity.update({ promptId, label, showAtDevice, expiresAtDevice }, new Date(expiresAtDevice));
  current = promptId;
  return true;
}

/** Matches LiveActivityImpl in src/countdown.ts: registerLiveActivity(liveActivity). */
export const liveActivity = {
  start({ promptId, label, showAtDevice, expiresAtDevice }: PromptForDevice): void {
    if (current === promptId && PulseCountdown?.getInstances().length) return;
    liveActivity.endAll();
    PulseCountdown?.start(
      { promptId, label, showAtDevice, expiresAtDevice },
      `${URL_SCHEME}://prompt/${promptId}`,
      new Date(expiresAtDevice),
    );
    current = promptId;
  },
  /** Ends the activity for this prompt; leaves a newer prompt's activity running. */
  end(promptId: string): void {
    if (current === null || current === promptId) liveActivity.endAll();
  },
  endAll(): void {
    current = waiting = null;
    for (const activity of PulseCountdown?.getInstances() ?? []) {
      activity.end('immediate').catch((e) => console.warn('Live Activity end failed', e));
    }
  },
};
