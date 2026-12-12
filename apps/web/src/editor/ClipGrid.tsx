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
// A moment shows this many cards until it is opened: a key moment can bring in thousands.
const FOLDED = 8;

/** The trigger a clip was filmed for. Clips of one moment are shown together. */
export interface Moment {
  key: string;
  label: string;
}

interface Group {
  moment: Moment | null;
  clips: Clip[];
}

function groupBy(clips: Clip[], moment?: (clip: Clip) => Moment): Group[] {
  if (!moment) return [{ moment: null, clips }];
  const groups = new Map<string, Group>();
  for (const clip of clips) {
    const m = moment(clip);
    const group = groups.get(m.key);
    if (group) group.clips.push(clip);
    else groups.set(m.key, { moment: m, clips: [clip] });
  }
  return [...groups.values()];
}

const round = 'grid size-10 place-items-center rounded-full text-lg font-bold shadow-lg ring-1 ring-white/30 transition-colors';

export function ClipGrid(props: {
  clips: Clip[];
  focused: string | null;
  checked: Set<string>;
  /** The clips in Selected. */
  picks: Set<string>;
  /** The clips in Discarded. */
  discards: Set<string>;
  /** Who filmed the clip. */
  author: (clip: Clip) => string;
  /** Given, the clips are grouped by the moment they were filmed for. */
  moment?: (clip: Clip) => Moment;
  /** Shown when there are no clips. */
  empty?: string;
  onFocus: (clip: Clip) => void;
  onCheck: (id: string) => void;
  onCheckMany: (ids: string[], on: boolean) => void;
  onPick: (id: string) => void;
  onDiscard: (id: string) => void;
  onDiscardMany: (ids: string[]) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const groups = groupBy(props.clips, props.moment);
  const grouped = !!props.moment;
  const [limit, setLimit] = useState(PAGE);
  // How many cards each moment shows, once opened.
  const [open, setOpen] = useState<Map<string, number>>(new Map());
  // A new set of clips starts again at the first page, with every moment folded.
  const first = props.clips[0]?.id;
  useEffect(() => {
    setLimit(PAGE);
    setOpen(new Map());
  }, [first, grouped]);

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

  // Moments are shown until a page of cards is on screen; the open clip is always shown.
  let budget = limit;
  let hiddenMoments = 0;
  const shown = groups.map((group) => {
    const key = group.moment?.key ?? '';
    const at = group.clips.findIndex((c) => c.id === props.focused);
    const base = grouped ? (open.get(key) ?? FOLDED) : budget;
    const count = Math.max(Math.min(base, group.clips.length), at + 1);
    if (budget <= 0 && at < 0) {
      hiddenMoments += 1;
      return { ...group, count: 0 };
    }
    budget -= count;
    return { ...group, count };
  });
  const hiddenCards = grouped ? 0 : Math.max(0, props.clips.length - shown[0]!.count);

  return (
    <div ref={box} className="relative max-h-[36rem] overflow-y-auto overscroll-contain rounded-xl">
      <div className="space-y-5">
        {shown.filter((g) => g.count > 0).map((group) => {
          const key = group.moment?.key ?? '';
          const ids = group.clips.map((c) => c.id);
          const allChecked = ids.every((id) => props.checked.has(id));
          const picked = ids.filter((id) => props.picks.has(id)).length;
          const rest = ids.filter((id) => !props.picks.has(id));
          return (
            <section key={key} aria-label={group.moment?.label}>
              {group.moment && (
                <header className="sticky top-0 z-10 mb-2 flex flex-wrap items-center gap-x-3 gap-y-2 bg-base/95 py-2 backdrop-blur">
                  <h3 className="text-sm font-bold text-ink">{group.moment.label}</h3>
                  <span className="text-sm tabular-nums text-muted">
                    {group.clips.length.toLocaleString()} {group.clips.length === 1 ? 'clip' : 'clips'}
                    {picked > 0 && <> · <span className="text-accent">{picked} selected</span></>}
                  </span>
                  <span className="ml-auto flex flex-wrap gap-2">
                    <button
                      type="button"
                      className="h-9 rounded-full border border-line px-4 text-sm hover:border-ink"
                      onClick={() => props.onCheckMany(ids, !allChecked)}
                    >
                      {allChecked ? 'Uncheck all' : 'Check all'}
                    </button>
                    {picked > 0 && rest.length > 0 && (
                      <button
                        type="button"
                        className="h-9 rounded-full border border-danger px-4 text-sm text-danger hover:bg-danger hover:text-base"
                        title="Keep the clips you selected from this moment, discard the others"
                        onClick={() => props.onDiscardMany(rest)}
                      >
                        Discard the other {rest.length.toLocaleString()}
                      </button>
                    )}
                  </span>
                </header>
              )}
              <ul className="grid grid-cols-[repeat(auto-fill,minmax(12rem,1fr))] gap-3">
                {group.clips.slice(0, group.count).map((clip) => (
                  <Card key={clip.id} clip={clip} {...props} />
                ))}
              </ul>
              {grouped && group.clips.length > FOLDED && (
                <div className="mt-2 flex gap-2">
                  {group.count < group.clips.length && (
                    <button
                      type="button"
                      className="h-9 rounded-full border border-line px-4 text-sm text-muted hover:text-ink"
                      onClick={() => setOpen((m) => new Map(m).set(key, group.count + PAGE))}
                    >
                      Show {Math.min(PAGE, group.clips.length - group.count)} more of {(group.clips.length - group.count).toLocaleString()}
                    </button>
                  )}
                  {group.count > FOLDED && (
                    <button
                      type="button"
                      className="h-9 rounded-full px-4 text-sm text-muted hover:text-ink"
                      onClick={() => setOpen((m) => { const next = new Map(m); next.delete(key); return next; })}
                    >
                      Show fewer
                    </button>
                  )}
                </div>
              )}
            </section>
          );
        })}
      </div>
      {(hiddenCards > 0 || hiddenMoments > 0) && (
        <button
          type="button"
          className="mt-3 h-10 w-full rounded-full border border-line text-sm text-muted hover:text-ink"
          onClick={() => setLimit(limit + PAGE)}
        >
          {hiddenCards > 0
            ? `Show ${Math.min(PAGE, hiddenCards)} more of ${hiddenCards.toLocaleString()}`
            : `Show more moments · ${hiddenMoments} left`}
        </button>
      )}
    </div>
  );
}

function Card(props: {
  clip: Clip;
  focused: string | null;
  checked: Set<string>;
  picks: Set<string>;
  discards: Set<string>;
  author: (clip: Clip) => string;
  onFocus: (clip: Clip) => void;
  onCheck: (id: string) => void;
  onPick: (id: string) => void;
  onDiscard: (id: string) => void;
}) {
  const { clip } = props;
  const status = STATUS[clip.status];
  const who = props.author(clip);
  const pickedIn = props.picks.has(clip.id);
  const discarded = props.discards.has(clip.id);
  const checked = props.checked.has(clip.id);
  const open = () => props.onFocus(clip);
  return (
    <li
      data-clip={clip.id}
      className={`relative overflow-hidden rounded-xl border-2 bg-panel ${
        props.focused === clip.id ? 'border-accent' : checked ? 'border-ink/60' : 'border-line'
      }`}
    >
      <div className="relative">
        <button
          type="button"
          className="block w-full"
          aria-label={`Open clip by ${who} from ${clock(clip.recordedAt)}`}
          // A click must not scroll the page to the button.
          onMouseDown={(e) => e.preventDefault()}
          onClick={open}
        >
          <Skim clip={clip} />
        </button>
        <label
          className="absolute left-0 top-0 grid size-11 cursor-pointer place-items-center"
          title={checked ? 'Uncheck' : 'Check, to keep, reject or move many at once'}
        >
          <input
            type="checkbox"
            className="size-5 cursor-pointer accent-accent"
            aria-label={`Check clip by ${who} from ${clock(clip.recordedAt)}`}
            checked={checked}
            onChange={() => props.onCheck(clip.id)}
          />
        </label>
        {status.label && (
          <span className={`pointer-events-none absolute right-2 top-2 rounded-full px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider ${status.tone}`}>
            {status.label}
          </span>
        )}
        <button
          type="button"
          onClick={() => props.onDiscard(clip.id)}
          aria-pressed={discarded}
          aria-label={discarded ? 'Restore from Discarded' : 'Discard'}
          title={discarded ? 'Restore (D)' : 'Discard (D)'}
          className={`absolute bottom-2 left-2 ${round} ${
            discarded ? 'bg-danger text-base' : 'bg-black/75 text-ink hover:bg-danger hover:text-base'
          }`}
        >
          {discarded ? '↺' : '✕'}
        </button>
        <button
          type="button"
          onClick={() => props.onPick(clip.id)}
          aria-pressed={pickedIn}
          aria-label={pickedIn ? 'Remove from Selected' : 'Add to Selected'}
          title={pickedIn ? 'Remove from Selected (A)' : 'Add to Selected (A)'}
          className={`absolute bottom-2 right-2 ${round} ${
            pickedIn ? 'bg-accent text-base' : 'bg-black/75 text-ink hover:bg-accent hover:text-base'
          }`}
        >
          {pickedIn ? '✓' : '+'}
        </button>
      </div>
      {/* The card's words open the clip too; the picture's button is the one for the keyboard. */}
      <div className="cursor-pointer" onMouseDown={(e) => e.preventDefault()} onClick={open}>
        <span className="block truncate px-2 pt-1 text-xs font-bold text-ink" title={who}>{who}</span>
        <span className="flex justify-between gap-2 px-2 py-1 text-xs tabular-nums text-muted">
          <span>{clock(clip.recordedAt)}{clip.late && <span className="ml-1 text-warn">late</span>}</span>
          <span>{(clip.durationMs / 1000).toFixed(0)} s</span>
        </span>
      </div>
    </li>
  );
}
