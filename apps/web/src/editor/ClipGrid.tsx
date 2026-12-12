import type { Clip, ClipStatus } from '@pulse/shared';
import { useEffect, useRef, useState } from 'react';
import { clock } from '../ui';

/** Hover to skim through a clip, as in Final Cut and Premiere's bins. */
function Skim({ clip }: { clip: Clip }) {
  const [on, setOn] = useState(false);
  const video = useRef<HTMLVideoElement>(null);
  return (
    <span
      className="relative grid aspect-video place-items-center bg-black"
      onMouseEnter={() => setOn(true)}
      onMouseLeave={() => setOn(false)}
      onMouseMove={(e) => {
        const v = video.current;
        if (!v || !Number.isFinite(v.duration)) return;
        const box = e.currentTarget.getBoundingClientRect();
        v.currentTime = ((e.clientX - box.left) / box.width) * v.duration;
      }}
    >
      {clip.thumbUrl ? (
        <img
          src={clip.thumbUrl}
          alt=""
          loading="lazy"
          className={`h-full w-full object-contain ${clip.status === 'rejected' ? 'opacity-40' : ''}`}
        />
      ) : (
        <span className="text-xs text-muted">No picture</span>
      )}
      {on && <video ref={video} src={clip.fileUrl} muted preload="auto" className="absolute inset-0 size-full object-contain" />}
    </span>
  );
}

const STATUS: Record<ClipStatus, { label: string; tone: string }> = {
  uploaded: { label: '', tone: '' },
  kept: { label: 'Kept', tone: 'bg-live text-base' },
  rejected: { label: 'Rejected', tone: 'bg-danger text-base' },
  review: { label: 'Review', tone: 'bg-warn text-base' },
};

export function ClipGrid(props: {
  clips: Clip[];
  focused: string | null;
  checked: Set<string>;
  onFocus: (clip: Clip) => void;
  onCheck: (id: string) => void;
}) {
  const list = useRef<HTMLUListElement>(null);
  useEffect(() => {
    if (props.focused) list.current?.querySelector(`[data-clip="${props.focused}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [props.focused]);
  if (!props.clips.length) return <p className="text-muted">No clips match.</p>;
  return (
    <ul ref={list} className="grid grid-cols-[repeat(auto-fill,minmax(10rem,1fr))] gap-3">
      {props.clips.map((clip) => {
        const status = STATUS[clip.status];
        return (
          <li
            key={clip.id}
            data-clip={clip.id}
            className={`relative overflow-hidden rounded-xl border bg-panel ${
              props.focused === clip.id ? 'border-accent' : 'border-line'
            }`}
          >
            <button type="button" className="block w-full text-left" onClick={() => props.onFocus(clip)}>
              <Skim clip={clip} />
              <span className="flex justify-between gap-2 px-2 py-1 text-xs tabular-nums text-muted">
                <span>{clock(clip.recordedAt)}{clip.late && <span className="ml-1 text-warn">late</span>}</span>
                <span>{(clip.durationMs / 1000).toFixed(0)} s</span>
              </span>
            </button>
            <input
              type="checkbox"
              className="absolute left-2 top-2 size-4 accent-accent"
              aria-label={`Select clip from ${clock(clip.recordedAt)}`}
              checked={props.checked.has(clip.id)}
              onChange={() => props.onCheck(clip.id)}
            />
            {status.label && (
              <span className={`absolute right-2 top-2 rounded-full px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider ${status.tone}`}>
                {status.label}
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}
