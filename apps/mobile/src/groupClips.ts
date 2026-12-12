import type { ScheduleSlot } from '@pulse/shared';
import type { QueuedClip } from './uploads';

export function groupClips(slots: ScheduleSlot[], clips: QueuedClip[]) {
  const groups = new Map(slots.map(slot => [slot, [] as QueuedClip[]]));
  const standalone: QueuedClip[] = [];

  for (const clip of [...clips].sort((a, b) => a.recordedAt - b.recordedAt)) {
    const active = slots.filter(s => s.startsAt <= clip.recordedAt && clip.recordedAt < s.endsAt);
    const matches = active.length > 1 ? active.filter(s => s.stage === clip.label) : active;
    const group = matches.length === 1 && groups.get(matches[0]);
    if (group) group.push(clip);
    else standalone.push(clip);
  }

  return { groups, standalone };
}
