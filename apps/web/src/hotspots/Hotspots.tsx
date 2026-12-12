// Where people film, for the sponsor team: a heat map of the site for the prompts fired in the
// chosen time, with the stage fronts greyed out, and the busiest spots left to send a team to.
// The map zooms like a map app: click a place to zoom in on it, scroll or pinch to zoom in and out
// around the pointer, drag to move, + and − to zoom, Esc for the whole site. Tapping a numbered
// spot or a stage's count opens it: the map zooms in and shows its people in small groups, each
// with a count, adding up to its number. Positions are rough on purpose. The stages are the
// busiest places and show it, but they are marked as not for sponsors.
import type { Clip, PromptDetail } from '@pulse/shared';
import { memo, useEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import { card, heading } from '../ui';
import { AREAS, areaOf, filming, groups, hotspots, HOTSPOT_RADIUS, STAGE_GROUP_SIZE, spotPeople, stageCrowds, stagePeople, type AreaId, type Group, type Hotspot, type Spot, type StageCrowd } from './crowd';
import { inStageFront, path, PLACES, SITE, STAGE_FRONTS, view, VIEW_H, VIEW_W, type Pt } from './site';

/** What part of the map shows: how far in, and the point (drawing units) at the middle. */
export interface MapView {
  scale: number;
  x: number;
  y: number;
}
const WHOLE: MapView = { scale: 1, x: VIEW_W / 2, y: VIEW_H / 2 };
const MAX_SCALE = 4;

/** Keeps the map filling its frame: the middle can go no nearer an edge than half a screen. */
export function clampView({ scale, x, y }: MapView): MapView {
  const s = Math.min(MAX_SCALE, Math.max(1, scale));
  const halfW = VIEW_W / (2 * s);
  const halfH = VIEW_H / (2 * s);
  return { scale: s, x: Math.min(VIEW_W - halfW, Math.max(halfW, x)), y: Math.min(VIEW_H - halfH, Math.max(halfH, y)) };
}

/** Shows the prompts and clips it is given, which the page has already cut to its time window. */
export function Hotspots({ prompts, clips, from, now, words }: { prompts: PromptDetail[]; clips: Clip[]; from: number; now: number; words: string }) {
  // Worked out again every 2 seconds, as clips arrive: enough to look live, cheap enough to keep up.
  const tick = Math.floor(now / 2000);
  const spots = useMemo(
    () => filming(prompts, clips, from, now),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [tick, prompts.length, Math.floor(from / 2000)],
  );
  // Areas the viewer has switched off: a sponsor does not need the stages, always the busiest.
  const [hidden, setHidden] = useState<ReadonlySet<AreaId>>(new Set());
  const areas = useMemo(() => spots.map(areaOf), [spots]);
  const shown = useMemo(() => (hidden.size ? spots.filter((_, i) => !hidden.has(areas[i]!)) : spots), [spots, areas, hidden]);
  const perArea = useMemo(() => {
    const counts = new Map<AreaId, number>();
    for (const a of areas) counts.set(a, (counts.get(a) ?? 0) + 1);
    return counts;
  }, [areas]);
  const spotsFound = useMemo(() => hotspots(shown, 5, spots.length), [shown, spots.length]);
  const stagesShown = !hidden.has('stages');
  const toggle = (id: AreaId) => {
    const next = new Set(hidden);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setHidden(next);
  };
  const sponsorView = hidden.size === 1 && hidden.has('stages');
  const [mapView, setMapView] = useState<MapView>(WHOLE);
  const figure = useRef<HTMLElement>(null);
  const stages = useMemo(() => stageCrowds(spots), [spots]);
  // The opened spot, kept by where it is: the list re-ranks as clips arrive, the place stays.
  const [openAt, setOpenAt] = useState<Spot | null>(null);
  const [openStageId, setOpenStageId] = useState<string | null>(null);
  const openIndex = openAt ? spotsFound.findIndex((h) => Math.hypot(h.at[0] - openAt[0], h.at[1] - openAt[1]) < HOTSPOT_RADIUS) : -1;
  const opened = openIndex >= 0 ? spotsFound[openIndex]! : null;
  const openStage = stages.find((s) => s.id === openStageId) ?? null;
  const openGroups = useMemo(
    () => (opened ? groups(spotPeople(shown, opened)) : openStage && stagesShown ? groups(stagePeople(spots, openStage.id), STAGE_GROUP_SIZE) : []),
    [spots, shown, opened, openStage, stagesShown],
  );
  const changeView = (next: MapView) => {
    setMapView(next);
    // Zoomed back out, the spot closes.
    if (next.scale < 2) {
      setOpenAt(null);
      setOpenStageId(null);
    }
  };
  const focus = (at: Spot, scale: number) => {
    setMapView(clampView({ scale, x: at[0], y: at[1] }));
    figure.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  };
  const zoomTo = (h: Hotspot) => {
    setOpenStageId(null);
    setOpenAt(h.at);
    focus(h.at, 3.5);
  };
  const zoomToStage = (s: StageCrowd) => {
    setOpenAt(null);
    setOpenStageId(s.id);
    focus(s.at, 2.6);
  };

  return (
    <section aria-labelledby="hotspots" className={`${card} p-5`}>
      <h2 id="hotspots" className={heading.replace('mb-3 ', 'mb-1 ')}>Where people film · {words}</h2>
      <p className="mb-4 text-sm text-muted">
        For the sponsor team: the busiest spots where people have their phones out, away from the stages. Send the team there.
      </p>

      <div role="group" aria-label="What the map shows" className="mb-4 flex flex-wrap items-center gap-2 text-sm">
        <span className="mr-1 font-bold text-muted">Show</span>
        <button type="button" aria-pressed={!hidden.size} onClick={() => setHidden(new Set())} className={chip(!hidden.size, true)}>
          Everything
        </button>
        <button
          type="button"
          aria-pressed={sponsorView}
          onClick={() => {
            setHidden(new Set<AreaId>(['stages']));
            if (openStageId) changeView(WHOLE);
          }}
          className={chip(sponsorView, true)}
          title="Everything but the stages, which are always the busiest"
        >
          Sponsor view
        </button>
        <span className="mx-1 h-5 w-px bg-line" aria-hidden />
        {AREAS.map((a) => {
          const on = !hidden.has(a.id);
          return (
            <button
              key={a.id}
              type="button"
              aria-pressed={on}
              onClick={() => {
                toggle(a.id);
                if (a.id === 'stages' && on && openStageId) changeView(WHOLE);
              }}
              className={chip(on, false)}
            >
              {a.label} <span className="tabular-nums opacity-70">{(perArea.get(a.id) ?? 0).toLocaleString('en-US')}</span>
            </button>
          );
        })}
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_17rem]">
        <SiteMap
          ref={figure}
          spots={shown}
          hotspots={spotsFound}
          empty={!prompts.length && !spots.length}
          words={words}
          mapView={mapView}
          onView={changeView}
          opened={openIndex}
          openGroups={openGroups}
          onOpen={(i) => zoomTo(spotsFound[i]!)}
          stages={stagesShown ? stages : []}
          openStage={openStage?.id ?? null}
          onOpenStage={(id) => zoomToStage(stages.find((s) => s.id === id)!)}
        />
        <aside aria-label="Hotspots">
          <h3 className="mb-2 text-sm font-bold">Best spots for an activation</h3>
          {spotsFound.length ? (
            <ol className="space-y-2">
              {spotsFound.map((h, i) => (
                <li key={i}>
                  <button
                    type="button"
                    onClick={() => zoomTo(h)}
                    title="Zoom the map to this spot"
                    aria-pressed={i === openIndex}
                    className={`flex w-full items-center gap-3 rounded-xl border bg-base px-3 py-2 text-left hover:border-accent ${i === openIndex ? 'border-accent' : 'border-line'}`}
                  >
                    <span className="grid size-7 shrink-0 place-items-center rounded-full bg-accent text-sm font-black text-base">{i + 1}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-bold">Near {h.near.name}</span>
                      <span className="block text-sm text-muted">
                        <b className="tabular-nums text-ink">{h.people.toLocaleString('en-US')}</b> filming · {Math.round(h.share * 100)}% of the site
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ol>
          ) : (
            <p className="text-sm text-muted">
              {spots.length ? 'Nobody filming in the areas shown. Switch more on above.' : `No alerts sent ${words}. Fire one from the master panel and the spots show here.`}
            </p>
          )}
          {spots.length > 0 && (
            <>
              <h3 className="mb-2 mt-5 text-sm font-bold">Stages <span className="font-normal text-muted">· not for sponsors</span></h3>
              <ul className="space-y-2">
                {stages.map((s) => (
                  <li key={s.id}>
                    <button
                      type="button"
                      onClick={() => zoomToStage(s)}
                      title="Zoom the map to this stage"
                      aria-pressed={s.id === openStage?.id}
                      className={`flex w-full items-center justify-between gap-3 rounded-xl border bg-base px-3 py-2 text-left text-sm hover:border-ink ${s.id === openStage?.id ? 'border-ink' : 'border-line'}`}
                    >
                      <span className="truncate font-bold">{s.name}</span>
                      <span className="shrink-0 text-muted">
                        <b className="tabular-nums text-ink">{s.people.toLocaleString('en-US')}</b> · {Math.round(s.share * 100)}%
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
          <p className="mt-4 text-xs text-muted">
            {hidden.size > 0 && `${shown.length.toLocaleString('en-US')} shown on the map. `}
            {spots.length.toLocaleString('en-US')} people filmed for {prompts.length} {prompts.length === 1 ? 'alert' : 'alerts'}.
            Positions are simulated: phones do not send their location yet.
          </p>
        </aside>
      </div>
    </section>
  );
}

interface SiteMapProps {
  spots: Spot[];
  hotspots: Hotspot[];
  empty: boolean;
  words: string;
  mapView: MapView;
  onView: (next: MapView) => void;
  /** The index of the opened spot, or -1. */
  opened: number;
  openGroups: Group[];
  onOpen: (index: number) => void;
  stages: StageCrowd[];
  /** The id of the opened stage, or null. */
  openStage: string | null;
  onOpenStage: (id: string) => void;
  ref: React.RefObject<HTMLElement | null>;
}

function SiteMap({ spots, hotspots: found, empty, words, mapView, onView, opened, openGroups, onOpen, stages, openStage, onOpenStage, ref }: SiteMapProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (canvas.current) paintHeat(canvas.current, spots);
  }, [spots]);

  // Scroll or pinch zooms around the pointer, like a map app. Needs a listener that can stop the page scrolling.
  const latest = useRef(mapView);
  latest.current = mapView;
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      const v = latest.current;
      const factor = Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0025));
      const next = Math.min(MAX_SCALE, Math.max(1, v.scale * factor));
      // Out at the whole site, scrolling down moves the page on as usual.
      if (next === v.scale) return;
      e.preventDefault();
      const box = el.getBoundingClientRect();
      const fx = (e.clientX - box.left) / box.width - 0.5;
      const fy = (e.clientY - box.top) / box.height - 0.5;
      // The point under the pointer stays under the pointer.
      const px = v.x + fx * (VIEW_W / v.scale);
      const py = v.y + fy * (VIEW_H / v.scale);
      onView(clampView({ scale: next, x: px - fx * (VIEW_W / next), y: py - fy * (VIEW_H / next) }));
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && latest.current.scale > 1) onView(WHOLE);
    };
    el.addEventListener('wheel', wheel, { passive: false });
    window.addEventListener('keydown', key);
    return () => {
      el.removeEventListener('wheel', wheel);
      window.removeEventListener('keydown', key);
    };
  }, [ref, onView]);

  // A press that moves more than a few pixels is a drag that moves the map; otherwise a click that zooms in.
  const drag = useRef<{ x: number; y: number; start: MapView; moved: boolean } | null>(null);
  const [dragging, setDragging] = useState(false);
  const toMap = (e: PointerEvent<HTMLElement>, v: MapView) => {
    const box = e.currentTarget.getBoundingClientRect();
    const fx = (e.clientX - box.left) / box.width;
    const fy = (e.clientY - box.top) / box.height;
    return { x: v.x + (fx - 0.5) * (VIEW_W / v.scale), y: v.y + (fy - 0.5) * (VIEW_H / v.scale), perPx: VIEW_W / v.scale / box.width };
  };
  function down(e: PointerEvent<HTMLElement>) {
    if ((e.target as Element).closest('button')) return;
    drag.current = { x: e.clientX, y: e.clientY, start: mapView, moved: false };
  }
  function move(e: PointerEvent<HTMLElement>) {
    const d = drag.current;
    if (!d || mapView.scale === 1) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (!d.moved && Math.hypot(dx, dy) < 5) return;
    if (!d.moved) {
      d.moved = true;
      setDragging(true);
      e.currentTarget.setPointerCapture(e.pointerId);
    }
    const { perPx } = toMap(e, d.start);
    onView(clampView({ ...d.start, x: d.start.x - dx * perPx, y: d.start.y - dy * perPx }));
  }
  function up(e: PointerEvent<HTMLElement>) {
    const d = drag.current;
    drag.current = null;
    setDragging(false);
    if (!d || d.moved) return;
    const pin = (e.target as Element).closest('[data-spot]');
    if (pin) return onOpen(Number(pin.getAttribute('data-spot')));
    const stage = (e.target as Element).closest('[data-stage]');
    if (stage) return onOpenStage(stage.getAttribute('data-stage')!);
    const at = toMap(e, mapView);
    onView(clampView({ scale: mapView.scale * 2, x: at.x, y: at.y }));
  }

  const { scale, x, y } = mapView;
  // The layers grow from their top left corner, then shift so that (x, y) sits in the middle.
  const transform = `translate(${50 - (x / VIEW_W) * 100 * scale}%, ${50 - (y / VIEW_H) * 100 * scale}%) scale(${scale})`;
  const zoomBy = (factor: number) => onView(clampView({ scale: scale * factor, x, y }));
  const control = 'grid size-9 place-items-center rounded-full border border-line bg-panel/90 text-lg font-bold text-ink hover:border-ink disabled:opacity-40';

  return (
    <div className="min-w-0">
    <figure
      ref={ref}
      className={`relative scroll-mt-36 touch-none select-none overflow-hidden rounded-xl border border-line bg-[#0b0b0b] ${dragging ? 'cursor-grabbing' : scale < MAX_SCALE ? 'cursor-zoom-in' : 'cursor-grab'}`}
      style={{ aspectRatio: `${VIEW_W} / ${VIEW_H}` }}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={() => { drag.current = null; setDragging(false); }}
      onDoubleClick={(e) => e.preventDefault()}
    >
      <div
        className={`absolute inset-0 origin-top-left ${dragging ? '' : 'transition-transform duration-300 ease-out'}`}
        style={{ transform }}
      >
        <BaseMap />
        <canvas ref={canvas} className="absolute inset-0 size-full mix-blend-screen" style={{ filter: 'blur(4px)' }} aria-hidden />
        <svg viewBox={`0 0 ${VIEW_W} ${VIEW_H}`} className="absolute inset-0 size-full" role="img" aria-label="Map of the NIBIRU site with the busiest filming spots">
          <defs>
            <pattern id="stage-front" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <line x1="0" y1="0" x2="0" y2="8" stroke="#ffffff" strokeOpacity="0.07" strokeWidth="3" />
            </pattern>
          </defs>
          {STAGE_FRONTS.map((f) => (
            <path key={f.stage} d={path(f.area)} fill="url(#stage-front)" stroke="#ffffff" strokeOpacity="0.45" strokeWidth="1" strokeDasharray="3 3" />
          ))}
          {PLACES.filter((p) => p.kind === 'stage').map((p) => {
            const stage = SITE.stages.find((s) => s.id === p.id)!;
            const [cx, cy] = centre(stage.area);
            return (
              <text key={p.id} x={cx} y={cy + (p.id === 'arena' ? 26 : -16)} textAnchor="middle" className="fill-white text-[13px] font-black uppercase tracking-wider">
                {p.name}
              </text>
            );
          })}
          {found.map((h, i) =>
            i === opened ? (
              <g key={i}>
                <circle cx={h.at[0]} cy={h.at[1]} r={HOTSPOT_RADIUS} fill="#ffa0d1" fillOpacity="0.06" stroke="#ffa0d1" strokeWidth="0.6" strokeDasharray="2.5 2" />
                {openGroups.map((g) => {
                  const r = 3 + Math.sqrt(g.count) * 1.1;
                  return (
                    <g key={`${g.at[0]}-${g.at[1]}`}>
                      <title>{`About ${g.count} ${g.count === 1 ? 'person' : 'people'} filming here`}</title>
                      <circle cx={g.at[0]} cy={g.at[1]} r={r} fill="#ffa0d1" fillOpacity="0.9" stroke="#000" strokeWidth="0.5" />
                      <text x={g.at[0]} y={g.at[1] + r * 0.32} textAnchor="middle" className="fill-black font-black" style={{ fontSize: Math.max(3.2, r * 0.9) }}>
                        {g.count}
                      </text>
                    </g>
                  );
                })}
              </g>
            ) : (
              <g key={i} data-spot={i} className="cursor-pointer">
                <title>{`Spot ${i + 1}: ${h.people} filming. Click to open.`}</title>
                <circle cx={h.at[0]} cy={h.at[1]} r={HOTSPOT_RADIUS} fill="none" stroke="#ffa0d1" strokeWidth="1.5" strokeDasharray="5 4" />
                <circle cx={h.at[0]} cy={h.at[1]} r="13" fill="#ffa0d1" stroke="#000" strokeWidth="2" />
                <text x={h.at[0]} y={h.at[1] + 5} textAnchor="middle" className="fill-black text-[14px] font-black">{i + 1}</text>
                {scale > 1.5 && (
                  <text x={h.at[0]} y={h.at[1] + 30} textAnchor="middle" className="fill-white text-[9px] font-bold">
                    {h.people.toLocaleString('en-US')} filming
                  </text>
                )}
              </g>
            ),
          )}
          {stages.map((s) =>
            s.id === openStage ? (
              <g key={s.id}>
                {openGroups.map((g) => {
                  const r = 4 + Math.sqrt(g.count) * 0.75;
                  return (
                    <g key={`${g.at[0]}-${g.at[1]}`}>
                      <title>{`About ${g.count} ${g.count === 1 ? 'person' : 'people'} filming here`}</title>
                      <circle cx={g.at[0]} cy={g.at[1]} r={r} fill="#ffffff" fillOpacity="0.92" stroke="#000" strokeWidth="0.5" />
                      <text x={g.at[0]} y={g.at[1] + r * 0.32} textAnchor="middle" className="fill-black font-black" style={{ fontSize: Math.max(3.2, r * 0.85) }}>
                        {g.count}
                      </text>
                    </g>
                  );
                })}
              </g>
            ) : (
              <g key={s.id} data-stage={s.id} className="cursor-pointer">
                <title>{`${s.name}: ${s.people} filming in the stage crowd. Click to open.`}</title>
                <rect x={s.at[0] - 40} y={s.at[1] - 15} width="80" height="30" rx="15" fill="#ffffff" stroke="#000" strokeWidth="2" />
                <text x={s.at[0]} y={s.at[1] + 1} textAnchor="middle" className="fill-black text-[14px] font-black">
                  {s.people.toLocaleString('en-US')}
                </text>
                <text x={s.at[0]} y={s.at[1] + 10} textAnchor="middle" className="fill-[#555] text-[7px] font-bold uppercase tracking-wider">
                  filming
                </text>
                <text
                  x={s.at[0]}
                  y={s.at[1] + 27}
                  textAnchor="middle"
                  className="fill-[#d0d0d0] text-[9px] font-bold"
                  style={{ paintOrder: 'stroke', stroke: '#000', strokeWidth: 3, strokeOpacity: 0.75 }}
                >
                  Stage crowd · not for sponsors
                </text>
              </g>
            ),
          )}
        </svg>
      </div>
      <div className="absolute right-3 top-3 flex flex-col gap-2">
        <button type="button" className={control} aria-label="Zoom in" disabled={scale >= MAX_SCALE} onClick={() => zoomBy(2)}>+</button>
        <button type="button" className={control} aria-label="Zoom out" disabled={scale <= 1} onClick={() => zoomBy(0.5)}>−</button>
      </div>
      {scale > 1 && (
        <button
          type="button"
          className="absolute left-3 top-3 rounded-full border border-line bg-panel/90 px-4 py-1.5 text-sm font-bold hover:border-ink"
          onClick={() => onView(WHOLE)}
        >
          ← Whole site
        </button>
      )}
      {empty && (
        <p className="absolute inset-x-0 top-3 mx-auto w-fit rounded-full border border-line bg-panel px-4 py-1.5 text-sm text-muted">
          Nobody filmed {words}
        </p>
      )}
      <figcaption className="absolute bottom-3 left-3 flex items-center gap-2 rounded-full bg-black/70 px-3 py-1 text-xs text-muted">
        Fewer
        <span className="h-2 w-20 rounded-full" style={{ background: 'linear-gradient(90deg, rgba(70,60,200,0.3), #463cc8, #46aaff, #ff6ebe, #fff)' }} />
        More people filming · click or scroll to zoom, Esc for all
      </figcaption>
    </figure>
      {opened >= 0 && found[opened] && (
        <div className="mt-3 rounded-2xl border border-accent bg-base px-4 py-3 text-sm">
          <p className="font-bold">
            <span className="mr-2 inline-grid size-6 place-items-center rounded-full bg-accent text-xs font-black text-base">{opened + 1}</span>
            Near {found[opened].near.name}
          </p>
          <p className="mt-1 tabular-nums text-muted">
            <b className="text-ink">{found[opened].people.toLocaleString('en-US')}</b> people filmed here, in {openGroups.length} groups
            ({openGroups.slice(0, 4).map((g) => g.count).join(' + ')}{openGroups.length > 4 ? ' + …' : ''}).
          </p>
          <p className="mt-1 text-xs text-muted">Each bubble is a rough position, not anyone's exact place.</p>
        </div>
      )}
      {openStage && stages.find((s) => s.id === openStage) && (() => {
        const s = stages.find((x) => x.id === openStage)!;
        return (
          <div className="mt-3 rounded-2xl border border-ink bg-base px-4 py-3 text-sm">
            <p className="font-bold">{s.name} <span className="font-normal text-muted">· stage crowd, not for sponsors</span></p>
            <p className="mt-1 tabular-nums text-muted">
              <b className="text-ink">{s.people.toLocaleString('en-US')}</b> people filmed here, {Math.round(s.share * 100)}% of the site, in {openGroups.length} groups
              ({openGroups.slice(0, 4).map((g) => g.count).join(' + ')}{openGroups.length > 4 ? ' + …' : ''}).
            </p>
            <p className="mt-1 text-xs text-muted">Each bubble is a rough position, not anyone's exact place.</p>
          </div>
        );
      })()}
    </div>
  );
}

/** The site plan: sea, beach, grounds, lawns, walks, buildings and labels. Drawn once. */
const BaseMap = memo(function BaseMap() {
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
});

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
/** Each person warms the cells around them, fading with distance. */
const KERNEL = 7;
const WEIGHTS = Array.from({ length: (2 * KERNEL + 1) ** 2 }, (_, i) => {
  const dr = Math.floor(i / (2 * KERNEL + 1)) - KERNEL;
  const dc = (i % (2 * KERNEL + 1)) - KERNEL;
  return Math.exp(-(dc * dc + dr * dr) / 14);
});

/** Which heat cells fall in a stage front, worked out once. */
let stageMask: Uint8Array | null = null;
function stageCells(cols: number, rows: number, cell: number): Uint8Array {
  if (stageMask?.length === cols * rows) return stageMask;
  stageMask = new Uint8Array(cols * rows);
  for (let i = 0; i < stageMask.length; i++) {
    stageMask[i] = inStageFront([((i % cols) + 0.5) * cell, (Math.floor(i / cols) + 0.5) * cell]) ? 1 : 0;
  }
  return stageMask;
}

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
    for (let dr = -KERNEL; dr <= KERNEL; dr++) {
      for (let dc = -KERNEL; dc <= KERNEL; dc++) {
        const cc = c + dc;
        const rr = r + dr;
        if (cc < 0 || rr < 0 || cc >= cols || rr >= rows) continue;
        grid[rr * cols + cc]! += WEIGHTS[(dr + KERNEL) * (2 * KERNEL + 1) + dc + KERNEL]!;
      }
    }
  }
  // Scaled to the 99th percentile away from the stages, so every crowd shows; the packed stages
  // go past it and glow white, the hottest places on the map.
  const mask = stageCells(cols, rows, cell);
  const sorted = [...grid].filter((v, i) => v > 0 && !mask[i]).sort((a, b) => a - b);
  const top = sorted[Math.floor(sorted.length * 0.99)] ?? 1;
  const image = ctx.createImageData(cols, rows);
  // A power under one lifts the thin crowd between places, so the heat reads as a spread, not dots.
  // Quiet ground stays dark: below LOW nothing shows, then indigo, blue, pink and white at the peaks.
  const LOW = 0.15;
  const stops: [number, [number, number, number]][] = [[LOW, [70, 60, 200]], [0.42, [70, 170, 255]], [0.7, [255, 110, 190]], [1, [255, 255, 255]]];
  for (let i = 0; i < grid.length; i++) {
    const t = Math.min(1, grid[i]! / top) ** 0.6;
    if (t < LOW) continue;
    let k = 0;
    while (t > stops[k + 1]![0]) k++;
    const [a, [r1, g1, b1]] = stops[k]!;
    const [b, [r2, g2, b2]] = stops[k + 1]!;
    const f = (t - a) / (b - a);
    image.data[i * 4] = r1 + (r2 - r1) * f;
    image.data[i * 4 + 1] = g1 + (g2 - g1) * f;
    image.data[i * 4 + 2] = b1 + (b2 - b1) * f;
    const rise = Math.min(1, (t - LOW) / 0.35);
    image.data[i * 4 + 3] = 235 * rise * rise * (3 - 2 * rise);
  }
  ctx.putImageData(image, 0, 0);
}

/** A filter button: `strong` ones are the presets, filled pink when on; areas get an outline. */
function chip(on: boolean, strong: boolean): string {
  const base = 'rounded-full border px-3 py-1 font-bold';
  if (strong) return `${base} ${on ? 'border-accent bg-accent text-base' : 'border-line text-muted hover:text-ink'}`;
  return `${base} ${on ? 'border-ink/60 text-ink' : 'border-line text-muted line-through opacity-60 hover:opacity-100'}`;
}
