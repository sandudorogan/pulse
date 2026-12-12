// Sends a fired prompt to each target at its planned time. Spec section 5, "Firing a prompt".
import { toDeviceTime, type Prompt, type PromptFcmData, type PromptMessage } from '@pulse/shared';
import type { Store } from './db';
import type { PushSender } from './fcm';
import type { Hub } from './hub';

export function createDispatcher(store: Store, hub: Hub, push: PushSender | null) {
  const timers = new Set<ReturnType<typeof setTimeout>>();
  let stopped = false;

  function announce(promptId: string, deviceId: string) {
    const delivery = store.getDelivery(promptId, deviceId);
    if (delivery) hub.toPanels({ type: 'delivery', delivery });
  }

  function send({ createdAt: _createdAt, ...message }: Prompt, deviceId: string) {
    // Read again: the token or clock offset may have changed during the delay.
    const device = store.getDevice(deviceId);
    if (!device) return;
    const overSocket = hub.toPhone(deviceId, { type: 'prompt', prompt: message });
    if (overSocket) store.markSent(message.promptId, deviceId, Date.now());

    if (push && device.platform === 'android' && device.pushToken) {
      const ttl = Math.max(0, Math.ceil((message.showAt - Date.now()) / 1000)) + 60;
      void push(device.pushToken, fcmData(message, device.clockOffsetMs), ttl).then((result) => {
        if (stopped) return;
        store.markPushed(message.promptId, deviceId, result, Date.now());
        announce(message.promptId, deviceId);
      });
    }
    announce(message.promptId, deviceId);
  }

  return {
    dispatch(prompt: Prompt, targets: { deviceId: string; plannedSendAt: number }[]): void {
      for (const { deviceId, plannedSendAt } of targets) {
        const wait = plannedSendAt - Date.now();
        if (wait <= 0) {
          send(prompt, deviceId);
          continue;
        }
        const timer = setTimeout(() => {
          timers.delete(timer);
          send(prompt, deviceId);
        }, wait);
        timers.add(timer);
        announce(prompt.promptId, deviceId);
      }
    },
    stop(): void {
      stopped = true;
      for (const timer of timers) clearTimeout(timer);
    },
  };
}

function fcmData(m: PromptMessage, clockOffsetMs: number): PromptFcmData {
  return {
    promptId: m.promptId,
    kind: m.kind,
    label: m.label,
    showAt: String(m.showAt),
    expiresAt: String(m.expiresAt),
    showAtDevice: String(toDeviceTime(m.showAt, clockOffsetMs)),
    expiresAtDevice: String(toDeviceTime(m.expiresAt, clockOffsetMs)),
  };
}

export type Dispatcher = ReturnType<typeof createDispatcher>;
