import type { ScheduleSlot } from '@pulse/shared';
import type { groupClips } from './groupClips';
import type { QueuedClip } from './uploads';

function videoRow(clip: QueuedClip, event?: ScheduleSlot) {
  return { key: 'clip-' + clip.id, at: clip.recordedAt, clip, event };
}

export function timelineRows({ groups, standalone }: ReturnType<typeof groupClips>, grouped: boolean, now: number) {
  const events = Array.from(groups, ([slot, videos]) => ({
    key: 'slot-' + slot.id, at: slot.startsAt, slot, videos,
  }));
  const clips = standalone.map(clip => videoRow(clip));
  if (!grouped) {
    for (const event of events) {
      clips.push(...event.videos.map(clip => videoRow(clip, event.slot)));
      event.videos = [];
    }
  }
  return [...events, ...clips, { key: 'now', at: now }].sort((a, b) => a.at - b.at);
}

export function timelineOwners(rows: ReturnType<typeof timelineRows>) {
  const owners = rows.map(row => 'slot' in row ? row.slot : 'clip' in row ? row.event : undefined);
  const now = rows.findIndex(row => row.key === 'now');
  if (owners[now - 1] === owners[now + 1]) owners[now] = owners[now - 1];
  return owners;
}
