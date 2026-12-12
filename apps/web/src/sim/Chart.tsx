// One series of bars over the night, with a readout that follows the pointer or arrow keys.
import { useEffect, useRef, useState } from 'react';

export interface Bar {
  time: number;
  value: number;
  /** Text above the bar, for the few that need naming. */
  mark?: string;
  /** What the readout says after the time. */
  detail: string;
}

const HEIGHT = 220;
const TOP = 18;
const BOTTOM = 22;
const LEFT = 48;
const RIGHT = 18; // room for half of the last time label
const HOUR = 3_600_000;

export const hhmm = (ms: number) => new Date(ms).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });

/** The next round number at or above the largest value. */
function ceiling(value: number): number {
  const step = 10 ** Math.floor(Math.log10(Math.max(value, 1)));
  return [1, 2, 2.5, 4, 5, 10].map((m) => m * step).find((top) => top >= value)!;
}

export function BarChart(props: {
  label: string;
  bars: Bar[];
  from: number;
  to: number;
  /** A CSS colour for the bars. */
  color: string;
  /** In pixels. Left out, a bar is one minute wide. */
  barWidth?: number;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(600);
  const [picked, setPicked] = useState<number | null>(null);

  useEffect(() => {
    if (!box.current) return;
    const watcher = new ResizeObserver(([entry]) => setWidth(entry!.contentRect.width));
    watcher.observe(box.current);
    return () => watcher.disconnect();
  }, []);

  const { bars, from, to } = props;
  const plot = Math.max(1, width - LEFT - RIGHT);
  const floor = HEIGHT - BOTTOM;
  const top = ceiling(Math.max(...bars.map((b) => b.value), 1));
  const x = (time: number) => LEFT + ((time - from) / Math.max(1, to - from)) * plot;
  const y = (value: number) => floor - (value / top) * (floor - TOP);
  const bar = props.barWidth ?? Math.max(1, plot / ((to - from) / 60_000));
  const hourStep = plot / ((to - from) / HOUR) < 48 ? 2 : 1;
  const hours: number[] = [];
  for (let t = Math.ceil(from / HOUR) * HOUR; t <= to; t += hourStep * HOUR) hours.push(t);
  const shown = picked === null ? undefined : bars[picked];

  function nearest(clientX: number) {
    const at = clientX - box.current!.getBoundingClientRect().left;
    let best: number | null = null;
    bars.forEach((b, i) => {
      if (best === null || Math.abs(x(b.time) - at) < Math.abs(x(bars[best]!.time) - at)) best = i;
    });
    setPicked(best);
  }

  return (
    <div
      ref={box}
      className="relative"
      tabIndex={0}
      role="group"
      aria-label={`${props.label}. Arrow keys read the bars.`}
      onPointerMove={(e) => nearest(e.clientX)}
      onPointerLeave={() => setPicked(null)}
      onBlur={() => setPicked(null)}
      onKeyDown={(e) => {
        const move = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
        if (!move || !bars.length) return;
        e.preventDefault();
        setPicked((i) => Math.min(bars.length - 1, Math.max(0, (i ?? -move) + move)));
      }}
    >
      <svg width="100%" height={HEIGHT} aria-hidden="true" className="block text-[11px] tabular-nums">
        {[0, 0.5, 1].map((part) => (
          <g key={part}>
            <line x1={LEFT} x2={LEFT + plot} y1={y(top * part)} y2={y(top * part)} className="stroke-line" />
            <text x={LEFT - 8} y={y(top * part) + 4} textAnchor="end" className="fill-muted">
              {Math.round(top * part).toLocaleString('en-GB')}
            </text>
          </g>
        ))}
        {hours.map((t) => (
          <text key={t} x={x(t)} y={HEIGHT - 6} textAnchor="middle" className="fill-muted">
            {hhmm(t)}
          </text>
        ))}
        {bars.map((b, i) => (
          <g key={i}>
            {b.value > 0 && (
              <rect
                x={x(b.time) - bar / 2}
                y={y(b.value)}
                width={bar}
                height={floor - y(b.value)}
                rx={Math.min(3, bar / 2)}
                fill={props.color}
                // A dark edge keeps bars a few minutes apart from merging.
                className={bar > 4 ? 'stroke-panel' : undefined}
                opacity={picked === null || picked === i ? 1 : 0.55}
              />
            )}
            {b.mark && (
              <text x={x(b.time)} y={y(b.value) - 5} textAnchor="middle" className="fill-ink font-bold">
                {b.mark}
              </text>
            )}
          </g>
        ))}
        {shown && <line x1={x(shown.time)} x2={x(shown.time)} y1={TOP} y2={floor} className="stroke-muted" strokeDasharray="3 3" />}
      </svg>
      <p aria-live="polite" className="h-5 text-sm text-muted">
        {shown && (
          <>
            <span className="text-ink">{hhmm(shown.time)}</span> · {shown.detail}
          </>
        )}
      </p>
    </div>
  );
}
