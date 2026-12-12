// Where people film, for the sponsor team: a heat map of the site for the prompts fired in the
// last minutes, with the stage fronts greyed out, and the busiest spots left to send a team to.
import type { Clip, PromptDetail } from '@pulse/shared';
import { useEffect, useMemo, useRef, useState } from 'react';
import { card, heading } from '../ui';
import { filming, hotspots, HOTSPOT_RADIUS, type Hotspot, type Spot } from './crowd';
import { path, PLACES, SITE, STAGE_FRONTS, view, VIEW_H, VIEW_W, type Pt } from './site';

const WINDOWS = [10, 30, 60] as const;

export function Hotspots({ prompts, clips, now }: { prompts: PromptDetail[]; clips: Clip[]; now: number }) {
  const [minutes, setMinutes] = useState<(typeof WINDOWS)[number]>(10);
  // Moves on once a minute: a new crowd only when a prompt enters or leaves the window.
  const minute = Math.floor(now / 60_000) * 60_000;
  const from = minute - minutes * 60_000;
  const fired = prompts.filter((p) => p.createdAt >= from && p.createdAt <= now);
  const firedKey = fired.map((p) => p.promptId).join();
  const clipCount = clips.length;
  const spots = useMemo(
    () => filming(prompts, clips, from, now),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [firedKey, clipCount, from],
  );
  const spotsFound = useMemo(() => hotspots(spots), [spots]);

  return (
    <section aria-labelledby="hotspots" className={`${card} p-5`}>
      <div className="mb-1 flex flex-wrap items-center justify-between gap-3">
        <h2 id="hotspots" className={heading.replace('mb-3 ', '')}>Where people film · last {minutes} minutes</h2>
        <div role="group" aria-label="Time window" className="flex gap-1 rounded-full border border-line p-1 text-sm font-bold">
          {WINDOWS.map((m) => (
            <button
              key={m}
              type="button"
              aria-pressed={minutes === m}
              onClick={() => setMinutes(m)}
              className={`rounded-full px-3 py-1 ${minutes === m ? 'bg-accent text-base' : 'text-muted hover:text-ink'}`}
            >
              {m === 60 ? '1 h' : `${m} min`}
            </button>
          ))}
        </div>
      </div>
      <p className="mb-4 text-sm text-muted">
        For the sponsor team: the busiest spots where people have their phones out, away from the stages. Send the team there.
      </p>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_17rem]">
        <SiteMap spots={spots} hotspots={spotsFound} empty={!fired.length && !spots.length} minutes={minutes} />
        <aside aria-label="Hotspots">
          <h3 className="mb-2 text-sm font-bold">Best spots for an activation</h3>
          {spotsFound.length ? (
            <ol className="space-y-2">
              {spotsFound.map((h, i) => (
                <li key={`${h.at[0]}-${h.at[1]}`} className="flex items-center gap-3 rounded-xl border border-line bg-base px-3 py-2">
                  <span className="grid size-7 shrink-0 place-items-center rounded-full bg-accent text-sm font-black text-base">{i + 1}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-bold">Near {h.near.name}</span>
                    <span className="block text-sm text-muted">
                      <b className="tabular-nums text-ink">{h.people.toLocaleString('en-US')}</b> filming · {Math.round(h.share * 100)}% of the site
                    </span>
                  </span>
                </li>
              ))}
            </ol>
          ) : (
            <p className="text-sm text-muted">No prompts fired in the last {minutes} minutes. Fire one from the master panel and the spots show here.</p>
          )}
          <p className="mt-4 text-xs text-muted">
            {spots.length.toLocaleString('en-US')} people filmed for {fired.length} {fired.length === 1 ? 'prompt' : 'prompts'}.
            Positions are simulated: phones do not send their location yet.
          </p>
        </aside>
      </div>
    </section>
  );
}

function SiteMap({ spots, hotspots: found, empty, minutes }: { spots: Spot[]; hotspots: Hotspot[]; empty: boolean; minutes: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (canvas.current) paintHeat(canvas.current, spots);
  }, [spots]);

  return (
    <figure className="relative overflow-hidden rounded-xl border border-line bg-[#0b0b0b]" style={{ aspectRatio: `${VIEW_W} / ${VIEW_H}` }}>
      <BaseMap />
      <canvas ref={canvas} className="absolute inset-0 size-full mix-blend-screen" style={{ filter: 'blur(4px)' }} aria-hidden />
      <svg viewBox={`0 0 ${VIEW_W} ${VIEW_H}`} className="absolute inset-0 size-full" role="img" aria-label="Map of the NIBIRU site with the busiest filming spots">
        <defs>
          <pattern id="stage-front" width="10" height="10" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width="10" height="10" fill="#151515" opacity="0.88" />
            <line x1="0" y1="0" x2="0" y2="10" stroke="#3a3a3a" strokeWidth="4" />
          </pattern>
        </defs>
        {STAGE_FRONTS.map((f) => {
          const [x, y] = centre(f.area);
          return (
            <g key={f.stage}>
              <path d={path(f.area)} fill="url(#stage-front)" stroke="#555" strokeDasharray="4 4" />
              <text x={x} y={y - 4} textAnchor="middle" className="fill-[#9a9a9a] text-[11px] font-bold uppercase tracking-wider">Stage front</text>
              <text x={x} y={y + 10} textAnchor="middle" className="fill-[#777] text-[10px]">not for sponsors</text>
            </g>
          );
        })}
        {PLACES.filter((p) => p.kind === 'stage').map((p) => {
          const stage = SITE.stages.find((s) => s.id === p.id)!;
          const [x, y] = centre(stage.area);
          return (
            <text key={p.id} x={x} y={y + (p.id === 'arena' ? 26 : -16)} textAnchor="middle" className="fill-white text-[13px] font-black uppercase tracking-wider">
              {p.name}
            </text>
          );
        })}
        {found.map((h, i) => (
          <g key={`${h.at[0]}-${h.at[1]}`}>
            <circle cx={h.at[0]} cy={h.at[1]} r={HOTSPOT_RADIUS} fill="none" stroke="#ffa0d1" strokeWidth="1.5" strokeDasharray="5 4" />
            <circle cx={h.at[0]} cy={h.at[1]} r="13" fill="#ffa0d1" stroke="#000" strokeWidth="2" />
            <text x={h.at[0]} y={h.at[1] + 5} textAnchor="middle" className="fill-black text-[14px] font-black">{i + 1}</text>
          </g>
        ))}
      </svg>
      {empty && (
        <p className="absolute inset-x-0 top-3 mx-auto w-fit rounded-full border border-line bg-panel px-4 py-1.5 text-sm text-muted">
          Nobody filmed in the last {minutes} minutes
        </p>
      )}
      <figcaption className="absolute bottom-3 left-3 flex items-center gap-2 rounded-full bg-black/70 px-3 py-1 text-xs text-muted">
        Fewer
        <span className="h-2 w-20 rounded-full" style={{ background: 'linear-gradient(90deg, rgba(90,170,255,0.15), #5aaaff, #ff6ebe, #fff)' }} />
        More people filming
      </figcaption>
    </figure>
  );
}

/** The site plan: sea, beach, grounds, lawns, walks, buildings and labels. Drawn once. */
function BaseMap() {
  const label = (p: Pt, text: string, size = 10) => {
    const [x, y] = view(p);
    return <text x={x} y={y} textAnchor="middle" className="fill-[#8a8a8a] font-bold uppercase tracking-wider" style={{ fontSize: size }}>{text}</text>;
  };
  const tents: [number, number][] = [];
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 26; col++) tents.push(view([0.47 + col * 0.0105, 0.11 + row * 0.019]));
  }
  const [px, py] = view(SITE.parkCentre);
  return (
    <svg viewBox={`0 0 ${VIEW_W} ${VIEW_H}`} className="absolute inset-0 size-full" aria-hidden>
      <rect width={VIEW_W} height={VIEW_H} fill="#0d0f0d" />
      <path d={path(SITE.beach)} fill="#1c1a15" />
      <path d={path(SITE.sea)} fill="#0b1720" />
      {[0.25, 0.55, 0.85].map((y) => {
        const [x, vy] = view([0.975, y]);
        return <path key={y} d={`M${x - 12} ${vy} q6 -5 12 0 t12 0`} fill="none" stroke="#1d3342" strokeWidth="2" />;
      })}
      <line {...line(SITE.railway)} stroke="#2a2a2a" strokeWidth="3" strokeDasharray="10 6" />
      {SITE.roads.map((r, i) => <line key={i} {...line(r)} stroke="#262626" strokeWidth="10" />)}
      <path d={path(SITE.camping)} fill="#121512" stroke="#222" />
      {tents.map(([x, y], i) => <path key={i} d={`M${x - 4} ${y + 4} L${x} ${y - 4} L${x + 4} ${y + 4} Z`} fill="#2b2b2b" />)}
      <path d={path(SITE.grounds)} fill="#141414" stroke="#2c2c2c" strokeWidth="2" />
      {SITE.lawns.map((l, i) => <path key={i} d={path(l)} fill="#132016" />)}
      <ellipse cx={px} cy={py} rx="78" ry="70" fill="#132016" />
      <ellipse cx={px} cy={py} rx="78" ry="70" fill="none" stroke="#24301f" strokeWidth="6" />
      <line x1={px - 78} y1={py} x2={px + 78} y2={py} stroke="#24301f" strokeWidth="5" />
      <line x1={px} y1={py - 70} x2={px} y2={py + 70} stroke="#24301f" strokeWidth="5" />
      {SITE.walks.map((w, i) => (
        <polyline key={i} points={w.map((p) => view(p).join(',')).join(' ')} fill="none" stroke="#2a2723" strokeWidth="9" strokeLinejoin="round" strokeLinecap="round" />
      ))}
      {SITE.rounds.map((c, i) => {
        const [x, y] = view(c.at);
        return <circle key={i} cx={x} cy={y} r={c.r} fill="#1f1f1f" stroke="#333" />;
      })}
      {SITE.buildings.map((b, i) => <path key={i} d={path(b)} fill="#1e1e1e" stroke="#333" />)}
      {SITE.stages.map((s) => <path key={s.id} d={path(s.area)} fill="#2a2a2a" stroke="#ffa0d1" strokeWidth="2" />)}
      {label([0.6, 0.075], 'Camping', 12)}
      {(() => {
        const [x, y] = view([0.976, 0.5]);
        return <text x={x} y={y} transform={`rotate(-90 ${x} ${y})`} textAnchor="middle" className="fill-[#4d6b80] text-[11px] font-bold uppercase tracking-[0.3em]">Black Sea</text>;
      })()}
      {label([0.925, 0.06], 'Beach', 11)}
      {label([0.62, 0.95], 'Str. Henri Coandă', 10)}
      {PLACES.filter((p) => !['stage', 'beach', 'camping'].includes(p.kind)).map((p) => {
        const [x, y] = view(p.at);
        return (
          <g key={p.id}>
            <circle cx={x} cy={y} r="3" fill="#6a6a6a" />
            <text x={x} y={y - 8} textAnchor="middle" className="fill-[#8a8a8a] text-[10px] font-bold">{p.name}</text>
          </g>
        );
      })}
    </svg>
  );
}

const line = ([a, b]: Pt[]) => {
  const [x1, y1] = view(a!);
  const [x2, y2] = view(b!);
  return { x1, y1, x2, y2 };
};

function centre(area: Pt[]): [number, number] {
  const pts = area.map(view);
  return [pts.reduce((s, p) => s + p[0], 0) / pts.length, pts.reduce((s, p) => s + p[1], 0) / pts.length];
}

/** Paints the crowd as heat: pale blue where a few film, pink where many do, white at the peaks. */
function paintHeat(canvas: HTMLCanvasElement, spots: Spot[]) {
  const cell = 5;
  const cols = Math.ceil(VIEW_W / cell);
  const rows = Math.ceil(VIEW_H / cell);
  canvas.width = cols;
  canvas.height = rows;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const grid = new Float32Array(cols * rows);
  for (const [x, y] of spots) {
    const c = Math.floor(x / cell);
    const r = Math.floor(y / cell);
    for (let dr = -5; dr <= 5; dr++) {
      for (let dc = -5; dc <= 5; dc++) {
        const cc = c + dc;
        const rr = r + dr;
        if (cc < 0 || rr < 0 || cc >= cols || rr >= rows) continue;
        grid[rr * cols + cc]! += Math.exp(-(dc * dc + dr * dr) / 8);
      }
    }
  }
  // Scaled to the 99th percentile, so one packed stage front does not wash out the rest.
  const sorted = [...grid].filter((v) => v > 0).sort((a, b) => a - b);
  const top = sorted[Math.floor(sorted.length * 0.99)] ?? 1;
  const image = ctx.createImageData(cols, rows);
  // Quiet ground stays dark: below LOW nothing shows, then blue, pink and white at the peaks.
  const LOW = 0.14;
  const stops: [number, [number, number, number]][] = [[LOW, [90, 170, 255]], [0.5, [255, 110, 190]], [1, [255, 255, 255]]];
  for (let i = 0; i < grid.length; i++) {
    const t = Math.min(1, grid[i]! / top);
    if (t < LOW) continue;
    const k = t < 0.5 ? 0 : 1;
    const [a, [r1, g1, b1]] = stops[k]!;
    const [b, [r2, g2, b2]] = stops[k + 1]!;
    const f = (t - a) / (b - a);
    image.data[i * 4] = r1 + (r2 - r1) * f;
    image.data[i * 4 + 1] = g1 + (g2 - g1) * f;
    image.data[i * 4 + 2] = b1 + (b2 - b1) * f;
    const rise = Math.min(1, (t - LOW) / 0.3);
    image.data[i * 4 + 3] = 255 * rise * rise * (3 - 2 * rise);
  }
  ctx.putImageData(image, 0, 0);
}
