// Schedule per stage, camera footage and clip density on one time axis.
// A click moves the playhead; a drag selects a stretch of time. Zoomed in, each clip is its own block.
import type { Clip, Prompt, ScheduleSlot, Segment } from '@pulse/shared';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { countBins, hourMinute, scaled, tickLabel, ticks, within, type Range } from './time';

const BINS = 80;
const CLICK_PIXELS = 4;
// Up to this many clips in view, each is drawn on its own; beyond, a density chart.
const CLIP_BLOCKS = 40;
const LANES = 4;

/** Spreads overlapping clips over a few lanes, first free lane wins. */
function lanes(clips: Clip[]): Map<string, number> {
  const ends = new Array<number>(LANES).fill(-Infinity);
  const out = new Map<string, number>();
  for (const c of [...clips].sort((a, b) => a.recordedAt - b.recordedAt)) {
    let lane = ends.findIndex((end) => end <= c.recordedAt);
    if (lane < 0) lane = ends.indexOf(Math.min(...ends));
    ends[lane] = c.recordedAt + c.durationMs;
    out.set(c.id, lane);
  }
  return out;
}

const zoomButton = 'rounded-full border border-line px-3 py-1 disabled:opacity-40';

export function Timeline(props: {
  view: Range;
  /** The whole night, for zooming back out. */
  full: Range;
  focused: string | null;
  stages: string[];
  slots: ScheduleSlot[];
  segments: Segment[];
  clips: Clip[];
  prompts: Prompt[];
  playhead: number | null;
  selection: Range | null;
  onSeek: (time: number) => void;
  onSelect: (range: Range | null) => void;
  onZoom: (range: Range | null) => void;
  onFocus: (clip: Clip) => void;
}) {
  const { view } = props;
  const area = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; time: number } | null>(null);
  const [preview, setPreview] = useState<Range | null>(null);

  const left = (t: number) => `${((t - view.from) / (view.to - view.from)) * 100}%`;
  const width = (from: number, to: number) => `${((to - from) / (view.to - view.from)) * 100}%`;
  const timeAt = (x: number) => {
    const box = area.current!.getBoundingClientRect();
    const share = Math.min(1, Math.max(0, (x - box.left) / box.width));
    return view.from + share * (view.to - view.from);
  };
  const between = (a: number, b: number) => ({ from: Math.min(a, b), to: Math.max(a, b) });

  const inView = props.clips.filter((c) => c.recordedAt + c.durationMs >= view.from && c.recordedAt <= view.to);
  const blocks = inView.length <= CLIP_BLOCKS && view.to - view.from <= 20 * 60_000;
  const lane = lanes(inView);
  const bins = countBins(props.clips.map((c) => c.recordedAt), view, BINS);
  const { marks, step } = ticks(view);
  const zoomed = view.from > props.full.from || view.to < props.full.to;
  const zoomTo = (range: Range) => props.onZoom(within(range, props.full));

  // Ctrl or Alt + wheel zooms at the pointer, as in Premiere and Resolve. A native listener,
  // because React's wheel listener is passive and could not stop the page from zooming.
  const latest = useRef({ view, zoomTo });
  latest.current = { view, zoomTo };
  useEffect(() => {
    const box = area.current;
    if (!box) return;
    const wheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.altKey) return;
      e.preventDefault();
      const { view: v, zoomTo: zoom } = latest.current;
      const rect = box.getBoundingClientRect();
      const at = v.from + ((e.clientX - rect.left) / rect.width) * (v.to - v.from);
      zoom(scaled(v, e.deltaY < 0 ? 0.8 : 1.25, at));
    };
    box.addEventListener('wheel', wheel, { passive: false });
    return () => box.removeEventListener('wheel', wheel);
  }, []);
  const peak = Math.max(1, ...bins);
  const selection = preview ?? props.selection;
  const labels = [...props.stages, 'Master', 'Clips'];

  return (
    <section className="rounded-2xl border border-line bg-panel p-3">
      <div className="mb-2 flex flex-wrap items-center justify-end gap-2 text-xs text-muted">
        <span className="mr-auto">Drag to select · click to jump · Ctrl + wheel to zoom</span>
        <button type="button" className={zoomButton} disabled={!props.selection} onClick={() => props.selection && zoomTo(scaled(props.selection, 1.1))}>
          Zoom to selection
        </button>
        <button type="button" className={zoomButton} aria-label="Zoom in" onClick={() => zoomTo(scaled(view, 0.5))}>+</button>
        <button type="button" className={zoomButton} aria-label="Zoom out" disabled={!zoomed} onClick={() => zoomTo(scaled(view, 2))}>−</button>
        <button type="button" className={zoomButton} disabled={!zoomed} onClick={() => props.onZoom(null)}>Whole night</button>
      </div>
      <div className="flex gap-3">
        <div className="w-28 shrink-0 pt-6 text-xs text-muted">
          {labels.map((name) => <p key={name} className="h-9 truncate leading-9" title={name}>{name}</p>)}
        </div>
        <div
          ref={area}
          className="relative min-w-0 flex-1 cursor-crosshair touch-none select-none overflow-hidden"
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            drag.current = { x: e.clientX, time: timeAt(e.clientX) };
          }}
          onPointerMove={(e) => {
            const start = drag.current;
            if (start && Math.abs(e.clientX - start.x) > CLICK_PIXELS) setPreview(between(start.time, timeAt(e.clientX)));
          }}
          onPointerUp={(e) => {
            const start = drag.current;
            drag.current = null;
            setPreview(null);
            if (!start) return;
            if (Math.abs(e.clientX - start.x) > CLICK_PIXELS) props.onSelect(between(start.time, timeAt(e.clientX)));
            else props.onSeek(start.time);
          }}
          onPointerCancel={() => {
            drag.current = null;
            setPreview(null);
          }}
        >
          <div className="relative h-6 text-xs tabular-nums text-muted">
            {marks.map((t) => (
              <span key={t} className="absolute top-0 whitespace-nowrap border-l border-line pl-1" style={{ left: left(t) }}>{tickLabel(t, step)}</span>
            ))}
          </div>

          {props.stages.map((stage) => (
            <Track key={stage}>
              {props.slots.filter((s) => s.stage === stage && s.endsAt > view.from && s.startsAt < view.to).map((s) => (
                <div
                  key={s.id}
                  className="absolute inset-y-1 truncate rounded-lg border border-slot-line bg-slot px-2 text-xs leading-6"
                  // Cut to the window, so the name stays readable when zoomed in.
                  style={{ left: left(Math.max(s.startsAt, view.from)), width: width(Math.max(s.startsAt, view.from), Math.min(s.endsAt, view.to)) }}
                  title={`${s.artist} · ${hourMinute(s.startsAt)}–${hourMinute(s.endsAt)}`}
                >
                  {s.artist}
                </div>
              ))}
            </Track>
          ))}

          <Track>
            {props.segments.map((s) => (
              <div
                key={s.id}
                className="absolute inset-y-1 overflow-hidden bg-surface-2"
                style={{ left: left(s.startedAt), width: width(s.startedAt, s.startedAt + s.durationMs) }}
              >
                {s.thumbUrl && <img src={s.thumbUrl} alt="" draggable={false} className="h-full w-full object-cover" />}
              </div>
            ))}
          </Track>

          <Track>
            {blocks ? (
              inView.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  title={`${hourMinute(c.recordedAt)} · ${Math.round(c.durationMs / 1000)} s · ${c.status}`}
                  aria-label={`Clip at ${new Date(c.recordedAt).toLocaleTimeString('en-GB')}`}
                  // Its own click, not the timeline's drag or jump.
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={() => props.onFocus(c)}
                  className={`absolute h-1.5 min-w-1 rounded-sm ${
                    c.status === 'rejected' ? 'bg-danger/70' : c.status === 'kept' ? 'bg-live' : 'bg-clip'
                  } ${c.id === props.focused ? 'outline-2 outline-ink' : ''}`}
                  style={{ left: left(c.recordedAt), width: width(c.recordedAt, c.recordedAt + c.durationMs), top: 3 + lane.get(c.id)! * 8 }}
                />
              ))
            ) : (
              <div className="absolute inset-x-0 bottom-1 flex h-7 items-end">
                {bins.map((n, i) => (
                  <div key={i} className="flex-1 px-px">
                    <div className="bg-clip" style={{ height: `${(n / peak) * 28}px` }} />
                  </div>
                ))}
              </div>
            )}
          </Track>

          {props.prompts.filter((p) => p.showAt >= view.from && p.showAt <= view.to).map((p) => (
            <div
              key={p.promptId}
              className="absolute inset-y-6 w-0.5 bg-accent"
              style={{ left: left(p.showAt) }}
              title={`${p.label} · ${hourMinute(p.showAt)}`}
            >
              <span className="absolute -left-[3px] -top-1 size-2 rounded-full bg-accent" />
            </div>
          ))}

          {selection && (
            <div
              className="pointer-events-none absolute inset-y-6 border border-accent bg-accent/15"
              style={{ left: left(selection.from), width: width(selection.from, selection.to) }}
            />
          )}
          {props.playhead !== null && props.playhead >= view.from && props.playhead <= view.to && (
            <div className="pointer-events-none absolute inset-y-0 w-px bg-ink" style={{ left: left(props.playhead) }} />
          )}
        </div>
      </div>
    </section>
  );
}

const Track = ({ children }: { children: ReactNode }) => (
  <div className="relative h-9 border-t border-line">{children}</div>
);
