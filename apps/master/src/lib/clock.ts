import { offsetFromSamples, type ClockSample, type DeviceUpsertRequest, type TimeResponse } from '@pulse/shared';
import { request, type Settings } from './api';

export async function register(settings: Settings, id: string) {
  const samples: ClockSample[] = [];
  for (let i = 0; i < 5; i++) {
    const sentAt = Date.now();
    const { now } = await request<TimeResponse>(settings, '/time');
    samples.push({ sentAt, receivedAt: Date.now(), serverNow: now });
  }
  const clockOffsetMs = offsetFromSamples(samples);
  await request(settings, '/devices', {
    id, name: settings.name, role: 'master', platform: 'ios', clockOffsetMs,
  } satisfies DeviceUpsertRequest);
  return clockOffsetMs;
}
