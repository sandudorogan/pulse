import { type PromptForDevice, URL_SCHEME } from '@pulse/shared';
import { Platform } from 'react-native';

const PulseCountdown: typeof import('./PulseCountdown').default | null =
  Platform.OS === 'ios' ? require('./PulseCountdown').default : null;

/** The prompt the running activity counts down to; null after a relaunch. */
let current: string | null = null;

/** Matches LiveActivityImpl in src/countdown.ts: registerLiveActivity(liveActivity). */
export const liveActivity = {
  start({ promptId, label, showAtDevice, expiresAtDevice }: PromptForDevice): void {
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
    current = null;
    for (const activity of PulseCountdown?.getInstances() ?? []) {
      activity.end('immediate').catch((e) => console.warn('Live Activity end failed', e));
    }
  },
};
