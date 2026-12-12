// What the master panel and the demo view both follow: phones, prompts, clips and stages,
// loaded once and then kept current by the panel socket.
import type { Clip, Delivery, Device, PromptDetail, ScheduleResponse } from '@pulse/shared';
import { useCallback, useEffect, useState } from 'react';
import { panelSocket, request } from './api';

export const DEFAULT_STAGES = ['Main Stage', 'Secondary Stage'];

export function usePanel(key: string) {
  const [devices, setDevices] = useState<Device[]>([]);
  const [prompts, setPrompts] = useState<PromptDetail[]>([]);
  const [clips, setClips] = useState<Clip[]>([]);
  const [stages, setStages] = useState(DEFAULT_STAGES);
  const [live, setLive] = useState(false);
  const [error, setError] = useState('');

  const fail = useCallback((e: Error) => setError(e.message), []);

  const loadPrompts = useCallback(() => {
    request<PromptDetail[]>(key, '/prompts').then(setPrompts).catch(fail);
  }, [key, fail]);

  const load = useCallback(() => {
    request<Device[]>(key, '/devices')
      .then((list) => {
        setDevices(list);
        setError('');
      })
      .catch(fail);
    loadPrompts();
    request<Clip[]>(key, '/clips').then(setClips).catch(fail);
    // With no schedule imported yet, the default stages stand in.
    request<ScheduleResponse>(key, '/schedule')
      .then((slots) => {
        const names = [...new Set(slots.map((s) => s.stage))];
        setStages(names.length ? names : DEFAULT_STAGES);
      })
      .catch(() => {});
  }, [key, fail, loadPrompts]);

  useEffect(() => {
    if (!key) return;
    load();
    return panelSocket(
      key,
      () => {
        setLive(true);
        load();
      },
      () => setLive(false),
      (event) => {
        if (event.type === 'device') {
          setDevices((list) => upsert(list, event.device, (d) => d.id));
        } else if (event.type === 'delivery') {
          setPrompts((list) => list.map((p) => withDelivery(p, event.delivery)));
        } else if (event.type === 'schedule') {
          load();
        } else if (event.type === 'prompt') {
          loadPrompts();
        } else if (event.type === 'clip') {
          setClips((list) => upsert(list, event.clip, (c) => c.id));
          // Clip counts per prompt come from the server.
          loadPrompts();
        }
      },
    );
  }, [key, load, loadPrompts]);

  return { devices, prompts, clips, stages, live, error, setError, fail, loadPrompts };
}

function upsert<T>(list: T[], item: T, id: (x: T) => string): T[] {
  return list.some((x) => id(x) === id(item))
    ? list.map((x) => (id(x) === id(item) ? item : x))
    : [...list, item];
}

function withDelivery(prompt: PromptDetail, delivery: Delivery): PromptDetail {
  if (delivery.promptId !== prompt.promptId) return prompt;
  const deliveries = upsert(prompt.deliveries, delivery, (d) => d.deviceId);
  return {
    ...prompt,
    deliveries,
    counts: {
      ...prompt.counts,
      sent: deliveries.filter((d) => d.sentAt !== null).length,
      receivedBeforeShowAt: deliveries.filter((d) => d.receivedAt !== null && d.receivedAt <= prompt.showAt).length,
    },
  };
}

/** Seconds from `at` to zero, as "2.4 s before" or "0.3 s after". */
export function beforeZero(showAt: number, at: number | null | undefined): string {
  if (at == null) return '—';
  const s = (showAt - at) / 1000;
  return s >= 0 ? `${s.toFixed(1)} s before` : `${(-s).toFixed(1)} s after`;
}
