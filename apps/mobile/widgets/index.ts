import { type PromptForDevice, URL_SCHEME } from '@pulse/shared';
import { Platform } from 'react-native';

const PulseCountdown: typeof import('./PulseCountdown').default | null =
  Platform.OS === 'ios' ? require('./PulseCountdown').default : null;

/** Matches LiveActivityImpl in src/countdown.ts: registerLiveActivity(liveActivity). */
export const liveActivity = {
  start({ promptId, label, showAtDevice, expiresAtDevice }: PromptForDevice): void {
    liveActivity.endAll();
    PulseCountdown?.start(
      { promptId, label, showAtDevice, expiresAtDevice },
      `${URL_SCHEME}://prompt/${promptId}`,
      new Date(expiresAtDevice),
    );
  },
  endAll(): void {
    for (const activity of PulseCountdown?.getInstances() ?? []) {
      activity.end('immediate').catch((e) => console.warn('Live Activity end failed', e));
    }
  },
};
