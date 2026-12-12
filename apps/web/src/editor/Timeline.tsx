// Schedule per stage, camera footage and clip density on one time axis.
// A click moves the playhead; a drag selects a stretch of time.
import type { Clip, Prompt, ScheduleSlot, Segment } from '@pulse/shared';
import { useRef, useState, type ReactNode } from 'react';
import { countBins, hourMinute, ticks, type Range } from './time';

const BINS = 80;
const CLICK_PIXELS = 4;

export function Timeline(props: {
  view: Range;
  stages: string[];
  slots: ScheduleSlot[];
  segments: Segment[];
  clips: Clip[];
  prompts: Prompt[];
  playhead: number | null;
  selection: Range | null;
  onSeek: (time: number) => void;
  onSelect: (range: Range | null) => void;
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

  const bins = countBins(props.clips.map((c) => c.recordedAt), view, BINS);
  const peak = Math.max(1, ...bins);
  const selection = preview ?? props.selection;
  const labels = [...props.stages, 'Master', 'Clips'];

  return (
    <section className="rounded-2xl border border-line bg-panel p-3">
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
            {ticks(view).map((t) => (
              <span key={t} className="absolute top-0 border-l border-line pl-1" style={{ left: left(t) }}>{hourMinute(t)}</span>
            ))}
          </div>

          {props.stages.map((stage) => (
            <Track key={stage}>
              {props.slots.filter((s) => s.stage === stage).map((s) => (
                <div
                  key={s.id}
                  className="absolute inset-y-1 truncate rounded-lg border border-slot-line bg-slot px-2 text-xs leading-6"
                  style={{ left: left(s.startsAt), width: width(s.startsAt, s.endsAt) }}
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
            <div className="absolute inset-x-0 bottom-1 flex h-7 items-end">
              {bins.map((n, i) => (
                <div key={i} className="flex-1 px-px">
                  <div className="bg-clip" style={{ height: `${(n / peak) * 28}px` }} />
                </div>
              ))}
            </div>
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
