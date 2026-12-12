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

// A page of cards at a time: a night can hold thousands of clips.
const PAGE = 48;

export function ClipGrid(props: {
  clips: Clip[];
  focused: string | null;
  checked: Set<string>;
  /** The clips in Selected. */
  picks: Set<string>;
  /** Who filmed the clip. */
  author: (clip: Clip) => string;
  /** Shown when there are no clips. */
  empty?: string;
  onFocus: (clip: Clip) => void;
  onCheck: (id: string) => void;
  onPick: (id: string) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [limit, setLimit] = useState(PAGE);
  // A new set of clips starts again at the first page.
  const first = props.clips[0]?.id;
  useEffect(() => setLimit(PAGE), [first, props.clips.length]);
  // The open clip is always on a shown page.
  const at = props.clips.findIndex((c) => c.id === props.focused);
  const upTo = Math.max(limit, at + 1);

  // Bring the open card into view inside the box only, never moving the page.
  useEffect(() => {
    const frame = box.current;
    const card = frame?.querySelector<HTMLElement>(`[data-clip="${props.focused}"]`);
    if (!frame || !card) return;
    const top = card.offsetTop - frame.offsetTop;
    if (top < frame.scrollTop) frame.scrollTop = top;
    else if (top + card.offsetHeight > frame.scrollTop + frame.clientHeight) frame.scrollTop = top + card.offsetHeight - frame.clientHeight;
  }, [props.focused]);

  if (!props.clips.length) return <p className="text-muted">{props.empty ?? 'No clips here. Zoom out or clear the selection.'}</p>;
  return (
    <div ref={box} className="relative max-h-[32rem] overflow-y-auto overscroll-contain rounded-xl">
    <ul className="grid grid-cols-[repeat(auto-fill,minmax(10rem,1fr))] gap-3">
      {props.clips.slice(0, upTo).map((clip) => {
        const status = STATUS[clip.status];
        return (
          <li
            key={clip.id}
            data-clip={clip.id}
            className={`relative overflow-hidden rounded-xl border bg-panel ${
              props.focused === clip.id ? 'border-accent' : 'border-line'
            }`}
          >
            <button
              type="button"
              className="block w-full text-left"
              // A click must not scroll the page to the button.
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => props.onFocus(clip)}
            >
              <Skim clip={clip} />
              <span className="block truncate px-2 pt-1 text-xs font-bold text-ink" title={props.author(clip)}>{props.author(clip)}</span>
              <span className="flex justify-between gap-2 px-2 py-1 text-xs tabular-nums text-muted">
                <span>{clock(clip.recordedAt)}{clip.late && <span className="ml-1 text-warn">late</span>}</span>
                <span>{(clip.durationMs / 1000).toFixed(0)} s</span>
              </span>
            </button>
            <input
              type="checkbox"
              className="absolute left-2 top-2 size-4 accent-accent"
              aria-label={`Select clip by ${props.author(clip)} from ${clock(clip.recordedAt)}`}
              checked={props.checked.has(clip.id)}
              onChange={() => props.onCheck(clip.id)}
            />
            <button
              type="button"
              onClick={() => props.onPick(clip.id)}
              aria-pressed={props.picks.has(clip.id)}
              aria-label={props.picks.has(clip.id) ? 'Remove from Selected' : 'Add to Selected'}
              title={props.picks.has(clip.id) ? 'Remove from Selected (A)' : 'Add to Selected (A)'}
              className={`absolute bottom-9 right-2 grid size-7 place-items-center rounded-full text-sm font-bold shadow ${
                props.picks.has(clip.id) ? 'bg-accent text-base' : 'bg-black/70 text-ink hover:bg-accent hover:text-base'
              }`}
            >
              {props.picks.has(clip.id) ? '✓' : '+'}
            </button>
            {status.label && (
              <span className={`absolute right-2 top-2 rounded-full px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider ${status.tone}`}>
                {status.label}
              </span>
            )}
          </li>
        );
      })}
    </ul>
    {upTo < props.clips.length && (
      <button
        type="button"
        className="mt-3 w-full rounded-full border border-line py-2 text-sm text-muted hover:text-ink"
        onClick={() => setLimit(upTo + PAGE)}
      >
        Show {Math.min(PAGE, props.clips.length - upTo)} more of {props.clips.length - upTo}
      </button>
    )}
    </div>
  );
}
