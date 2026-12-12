import type { ScheduleSlot } from '@pulse/shared';
import type { QueuedClip } from './uploads';

function clipWindow(slot: ScheduleSlot, slots: ScheduleSlot[]) {
  const { startsAt, stage, night } = slot;
  let end = slot.endsAt;
  if (end === startsAt) {
    // A milestone divides its enclosing programme until the next event on its track.
    const sameNight = slots.filter(s => s.night === night);
    const parents = sameNight.filter(s => s.startsAt <= startsAt && startsAt < s.endsAt);
    const later = sameNight.filter(s => s.stage === stage && s.startsAt > startsAt);
    if (parents.length) end = Math.min(...parents.map(s => s.endsAt), ...later.map(s => s.startsAt));
  }
  return { slot, end, duration: end - startsAt };
}

export function groupClips(slots: ScheduleSlot[], clips: QueuedClip[]) {
  const groups = new Map(slots.map(slot => [slot, [] as QueuedClip[]]));
  const standalone: QueuedClip[] = [];
  const windows = slots.map(slot => clipWindow(slot, slots));

  for (const clip of [...clips].sort((a, b) => a.recordedAt - b.recordedAt)) {
    const active = windows.filter(w => w.slot.startsAt <= clip.recordedAt && clip.recordedAt < w.end);
    const shortest = Math.min(...active.map(w => w.duration));
    const best = active.filter(w => w.duration === shortest);
    const matches = best.length > 1 ? best.filter(w => w.slot.stage === clip.label) : best;
    const group = matches.length === 1 && groups.get(matches[0].slot);
    if (group) group.push(clip);
    else standalone.push(clip);
  }

  return { groups, standalone };
}
