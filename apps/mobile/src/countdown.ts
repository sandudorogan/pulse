// Platform countdowns outside the app's own screen.
// Android: the native notification module (tech spec 7).
// iPhone: the Live Activity, owned by part B in apps/mobile/widgets.
import { Platform } from 'react-native';
import type { PromptForDevice } from '@pulse/shared';
import { PulseCountdown } from '../modules/pulse-countdown';
import { liveActivity as widgetsLiveActivity } from '../widgets';

export interface LiveActivityImpl {
  start(prompt: PromptForDevice): void;
  end(promptId: string): void;
  endAll(): void;
}

// Part B's Live Activity (apps/mobile/widgets). It is a no-op off iPhone.
let liveActivity: LiveActivityImpl | null = widgetsLiveActivity;

export function registerLiveActivity(impl: LiveActivityImpl): void {
  liveActivity = impl;
}

/**
 * Native countdown for a prompt the app learned about. Never throws.
 * Android buzzes only when asked: with the app open, the Prompt screen gives its own haptics.
 */
export function startSystemCountdown(p: PromptForDevice, vibrate = false): void {
  try {
    if (Platform.OS === 'android') PulseCountdown?.showCountdown({ ...p, vibrate });
    else liveActivity?.start(p);
  } catch (e) {
    console.warn('startSystemCountdown failed', e);
  }
}

/** Ends the countdown for this prompt, or every countdown when no prompt is given. */
export function endSystemCountdown(promptId?: string): void {
  try {
    if (Platform.OS === 'android') PulseCountdown?.cancel(promptId ?? '');
    else if (promptId) liveActivity?.end(promptId);
    else liveActivity?.endAll();
  } catch (e) {
    console.warn('endSystemCountdown failed', e);
  }
}
