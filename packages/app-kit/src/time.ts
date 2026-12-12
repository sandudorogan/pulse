import type { PromptForDevice, PromptMessage } from '@pulse/shared';
import { toDeviceTime } from '@pulse/shared';

/** Server clock now, from the phone clock and the stored offset. */
export function serverNow(clockOffsetMs: number): number {
  return Date.now() + clockOffsetMs;
}

export function withDeviceTimes(p: PromptMessage, clockOffsetMs: number): PromptForDevice {
  return {
    ...p,
    showAtDevice: toDeviceTime(p.showAt, clockOffsetMs),
    expiresAtDevice: toDeviceTime(p.expiresAt, clockOffsetMs),
  };
}

/** Whole seconds left until `at` (server ms), never below zero. */
export function secondsLeft(at: number, clockOffsetMs: number): number {
  return Math.max(0, Math.ceil((at - serverNow(clockOffsetMs)) / 1000));
}

export function randomId(): string {
  const r = () => Math.random().toString(36).slice(2, 10);
  return `${Date.now().toString(36)}-${r()}${r()}`;
}
