// The editor (mockups 8 and 12): monitors, timeline, clip grid, keep or reject.
import type {
  Clip, ClipPatchRequest, ClipStatus, Device, PromptDetail, ScheduleResponse, ScheduleSlot, Segment,
} from '@pulse/shared';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { panelSocket, request } from '../api';
import { clock, control, heading, Shell, useAccessKey, useServerNow } from '../ui';
import { AddStageVideo, addSampleStageVideo } from './AddStageVideo';
import { ClipGrid, type Moment } from './ClipGrid';
import { ClipMonitor, MasterMonitor, SyncToggle, type Cue, type Follow, type Seek } from './Monitors';
import { Timeline } from './Timeline';
import { clipStage, feedPosition, footageStretch, hourMinute, nightOf, scaled, windowOf, within, type Range } from './time';

type Sort = 'time' | 'brightness' | 'duration';

const byStart = (a: Segment, b: Segment) => a.startedAt - b.startedAt || a.seq - b.seq;

function upsert<T extends { id: string }>(list: T[], item: T): T[] {
  return list.some((x) => x.id === item.id)
    ? list.map((x) => (x.id === item.id ? item : x))
    : [...list, item];
}

const PICKS_KEY = 'pulse-selected-clips';
const DISCARDS_KEY = 'pulse-discarded-clips';
const BIN_KEY = 'pulse-bin';
const SOUND_KEY = 'pulse-sound';
// Two master ticks further apart than this are a jump, not playback: no clip starts on the way.
const PLAYBACK_STEP_MS = 6_000;
/** /editor?trigger=<id> opens on that trigger's clips; the master panel links here. */
const PROMPT_PARAM = 'trigger';
const linkedPrompt = () => new URLSearchParams(location.search).get(PROMPT_PARAM) ?? '';

/** Keeps the address in step with the prompt filter, so a reload shows the same clips. */
function linkPrompt(id: string) {
  const url = new URL(location.href);
  if (id) url.searchParams.set(PROMPT_PARAM, id);
  else url.searchParams.delete(PROMPT_PARAM);
  history.replaceState(null, '', url);
}

/** Which monitor plays its sound. The stage camera's sound is the better one, so it is the default. */
type Sound = 'master' | 'clip';

type Bin = 'selected' | 'library' | 'discarded';
const BINS: Bin[] = ['selected', 'library', 'discarded'];
const saved = (name: string) => new Set(JSON.parse(localStorage.getItem(name) ?? '[]') as string[]);

export function Editor() {
  const key = useAccessKey();
  const now = useServerNow(key);
  const [clips, setClips] = useState<Clip[]>([]);
  // Who filmed each clip: the device name the attendee set in the app. Only the editor shows it.
  const [devices, setDevices] = useState<Device[]>([]);
  const [segments, setSegments] = useState<Segment[]>([]);
  const [slots, setSlots] = useState<ScheduleSlot[]>([]);
  const [prompts, setPrompts] = useState<PromptDetail[]>([]);
  const [live, setLive] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState('');

  const [nightChoice, setNight] = useState('');
  const [stage, setStage] = useState('');
  const [artist, setArtist] = useState('');
  // /editor?trigger=<promptId>, from the master panel: open on that trigger's clips.
  const opening = useRef<string | null>(linkedPrompt() || null);
  const [promptId, setPromptId] = useState(opening.current ?? '');
  const [status, setStatus] = useState<ClipStatus | ''>('');
  const [timing, setTiming] = useState<'' | 'onTime' | 'late'>('');
  const [sort, setSort] = useState<Sort>('time');
  const [search, setSearch] = useState('');
  const [selection, setSelection] = useState<Range | null>(null);
  // Undefined: the default, the stretch with master footage. Null: the whole night.
  const [zoom, setZoom] = useState<Range | null | undefined>(undefined);
  const [playhead, setPlayhead] = useState<number | null>(null);
  const [seek, setSeek] = useState<Seek | null>(null);
  const [sync, setSync] = useState(true);
  const [follow, setFollow] = useState<Follow | null>(null);
  const [scrub, setScrub] = useState<Seek | null>(null);
  const [cue, setCue] = useState<Cue | null>(null);
  // The feed's moment at its last tick while playing, to see which clips it has just reached.
  const lastTick = useRef<number | null>(null);
  const [focused, setFocused] = useState<string | null>(null);
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [help, setHelp] = useState(false);
  const [sound, setSound] = useState<Sound>(() => (localStorage.getItem(SOUND_KEY) === 'clip' ? 'clip' : 'master'));
  const chooseSound = (next: Sound) => {
    setSound(next);
    localStorage.setItem(SOUND_KEY, next);
  };
  // The clips you work with, picked from the library, and the ones you put aside. Kept in this browser.
  const [picks, setPicks] = useState<Set<string>>(() => saved(PICKS_KEY));
  const [discards, setDiscards] = useState<Set<string>>(() => saved(DISCARDS_KEY));
  const [bin, setBin] = useState<Bin>(() => {
    const last = localStorage.getItem(BIN_KEY) as Bin | null;
    if (linkedPrompt() || !last || !BINS.includes(last)) return 'library';
    return last === 'selected' && !picks.size ? 'library' : last;
  });

  const fail = useCallback((e: Error) => setError(e.message), []);

  const load = useCallback(() => {
    Promise.all([
      request<Clip[]>(key, '/clips'),
      request<Segment[]>(key, '/segments'),
      request<ScheduleResponse>(key, '/schedule'),
      request<PromptDetail[]>(key, '/prompts'),
      request<Device[]>(key, '/devices'),
    ])
      .then(([c, s, sl, p, d]) => {
        setClips(c);
        setDevices(d);
        setSegments(s);
        setSlots(sl);
        setPrompts(p);
        setLoaded(true);
        setError('');
      })
      .catch(fail);
  }, [key, fail]);

  useEffect(() => {
    if (!key) return;
    load();
    return panelSocket(
      key,
      () => {
        setLive(true);
        load();
      },
      () => setLive(false),
      (event) => {
        if (event.type === 'clip') setClips((list) => upsert(list, event.clip));
        else if (event.type === 'device') setDevices((list) => upsert(list, event.device));
        else if (event.type === 'segment') setSegments((list) => upsert(list, event.segment).sort(byStart));
        else if (event.type === 'schedule' || event.type === 'prompt') load();
      },
    );
  }, [key, load]);

  const eventNight = useMemo(() => {
    const cache = new Map<number, string>();
    return (ms: number) => {
      if (!cache.has(ms)) cache.set(ms, nightOf(ms, slots));
      return cache.get(ms)!;
    };
  }, [slots]);
  const filmed = [...segments.map(s => s.startedAt), ...clips.map(c => c.recordedAt)];
  // A night with a prompt fired counts too, so a linked prompt's night is in the list.
  const nights = [...new Set([...slots.map(s => s.night), ...filmed.map(eventNight), ...prompts.map((p) => eventNight(p.showAt))])].sort();
  // A prompt opened from a link shows its own night until another night is picked.
  const linked = !nightChoice && promptId ? prompts.find((p) => p.promptId === promptId) : undefined;
  const night = nightChoice || (linked ? eventNight(linked.showAt) : null) || (filmed.length ? eventNight(Math.max(...filmed)) : (nights.at(-1) ?? ''));

  const nightSlots = slots.filter((s) => s.night === night);
  const nightSegments = segments.filter((s) => eventNight(s.startedAt) === night);
  const nightClips = clips.filter((c) => eventNight(c.recordedAt) === night);
  const nightPrompts = prompts.filter((p) => eventNight(p.showAt) === night);
  const stages = [...new Set(nightSlots.map((s) => s.stage))].sort();
  const full = windowOf([
    ...nightSlots.map((s) => ({ from: s.startsAt, to: s.endsAt })),
    ...nightSegments.map((s) => ({ from: s.startedAt, to: s.startedAt + s.durationMs })),
    ...nightClips.map((c) => ({ from: c.recordedAt, to: c.recordedAt + c.durationMs })),
  ]);
  const stretch = footageStretch(nightSegments, nightClips.map((c) => c.recordedAt));
  const footage = full && stretch ? within(windowOf([stretch])!, full) : null;
  const current = zoom === undefined ? footage : zoom;
  const view = full && current ? current : full;

  // Opened for one trigger: its night, the library, zoomed to its clips, the feed at its zero.
  useEffect(() => {
    const id = opening.current;
    if (!loaded || !id) return;
    opening.current = null;
    const prompt = prompts.find((p) => p.promptId === id);
    if (!prompt) return;
    setNight(eventNight(prompt.showAt));
    setBin('library');
    const own = clips.filter((c) => c.promptId === id).map((c) => ({ from: c.recordedAt, to: c.recordedAt + c.durationMs }));
    setZoom(windowOf(own.length ? own : [{ from: prompt.showAt, to: prompt.showAt }]));
    jump(prompt.showAt);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded]);

  // With no stage footage at all, the sample video becomes the master feed, once per visit.
  const sampled = useRef(false);
  useEffect(() => {
    if (!loaded || segments.length || sampled.current) return;
    sampled.current = true;
    addSampleStageVideo(key, nightClips, now).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded, segments.length]);

  const labels = new Map(nightPrompts.map(p => [p.promptId, p.label]));
  const scoped = nightClips.filter(c =>
    (!promptId || c.promptId === promptId) &&
    (!stage || clipStage(c.recordedAt, labels.get(c.promptId), nightSlots) === stage),
  );
  const names = useMemo(() => new Map(devices.map((d) => [d.id, d.name])), [devices]);
  const author = (c: Clip) => names.get(c.deviceId) || 'Unknown phone';
  const words = search.trim().toLowerCase();
  // The clips section shows what the timeline shows: the selection, else the zoomed window.
  const zoomed = !!(current && full && (current.from > full.from || current.to < full.to));
  const span = selection ?? (zoomed ? view : null);
  const matches = (c: Clip) =>
    (!status || c.status === status) &&
    (!timing || c.late === (timing === 'late')) &&
    (!words || `${author(c)} ${c.description ?? ''} ${c.tags.join(' ')}`.toLowerCase().includes(words));
  const order = (a: Clip, b: Clip) => {
    if (sort === 'brightness') return (b.brightness ?? -1) - (a.brightness ?? -1);
    if (sort === 'duration') return b.durationMs - a.durationMs;
    return a.recordedAt - b.recordedAt;
  };
  // Selected and Discarded: every such clip of the night, wherever the timeline is.
  const chosen = scoped.filter((c) => picks.has(c.id) && matches(c)).sort(order);
  const thrown = scoped.filter((c) => discards.has(c.id) && matches(c)).sort(order);
  // The library leaves out what was discarded.
  const kept = scoped.filter((c) => !discards.has(c.id));
  const library = kept
    .filter((c) => (!span || (c.recordedAt + c.durationMs >= span.from && c.recordedAt <= span.to)) && matches(c))
    .sort(order);
  const shown = bin === 'selected' ? chosen : bin === 'discarded' ? thrown : library;
  const pickedCount = scoped.filter((c) => picks.has(c.id)).length;
  const discardedCount = scoped.filter((c) => discards.has(c.id)).length;
  // In the library, clips filmed for the same trigger are shown together: a key moment brings in hundreds at once.
  const promptOf = new Map(nightPrompts.map((p) => [p.promptId, p]));
  const moment = (c: Clip): Moment => {
    const p = promptOf.get(c.promptId);
    if (!p) return { key: '', label: 'Filmed with Record now' };
    return { key: p.promptId, label: `${clock(p.showAt)} · ${p.kind === 'key' ? 'Key moment' : 'Random moment'}` };
  };
  // Only what is on screen can be kept or rejected.
  const picked = shown.filter((c) => checked.has(c.id));
  const focusedClip = clips.find((c) => c.id === focused) ?? null;

  const [binOpen, setBinOpen] = useState(() => localStorage.getItem('pulse-bin-open') !== '0');
  function toggleBin() {
    setBinOpen(!binOpen);
    localStorage.setItem('pulse-bin-open', binOpen ? '0' : '1');
  }

  /** Selected and Discarded never share a clip: putting it in one takes it out of the other. */
  function move(ids: string[], into: 'picks' | 'discards', on: boolean) {
    const edit = (set: Set<string>, add: boolean, name: string) => {
      const next = new Set(set);
      for (const id of ids) add ? next.add(id) : next.delete(id);
      localStorage.setItem(name, JSON.stringify([...next]));
      return next;
    };
    if (into === 'picks') {
      setPicks((set) => edit(set, on, PICKS_KEY));
      if (on) setDiscards((set) => edit(set, false, DISCARDS_KEY));
    } else {
      setDiscards((set) => edit(set, on, DISCARDS_KEY));
      if (on) setPicks((set) => edit(set, false, PICKS_KEY));
    }
    if (on) setChecked((set) => (ids.some((id) => set.has(id)) ? new Set([...set].filter((id) => !ids.includes(id))) : set));
  }
  const setPicked = (ids: string[], on: boolean) => move(ids, 'picks', on);
  const setDiscarded = (ids: string[], on: boolean) => move(ids, 'discards', on);
  const togglePick = (id: string) => setPicked([id], !picks.has(id));
  /** Discard a clip, or restore it. When it leaves the grid, the next one opens. */
  function toggleDiscard(id: string) {
    const on = !discards.has(id);
    const leaves = on ? bin !== 'discarded' : bin === 'discarded';
    if (leaves && id === focused) {
      const at = shown.findIndex((c) => c.id === id);
      const next = shown[at + 1] ?? shown[at - 1];
      if (next) focusClip(next);
      else setFocused(null);
    }
    setDiscarded([id], on);
  }
  function showBin(which: Bin) {
    setBin(which);
    localStorage.setItem(BIN_KEY, which);
    setChecked(new Set());
  }

  /** The master feed played on to this moment. A selected clip that starts on the way opens and plays. */
  function masterTime(time: number) {
    setPlayhead(time);
    const before = lastTick.current;
    lastTick.current = time;
    if (before === null || time <= before || time - before > PLAYBACK_STEP_MS) return;
    const reached = scoped.filter((c) => picks.has(c.id) && c.id !== focused && c.recordedAt > before && c.recordedAt <= time);
    const next = reached.at(-1);
    if (!next) return;
    setFollow(null);
    setFocused(next.id);
    setCue((c) => ({ clipId: next.id, time, id: (c?.id ?? 0) + 1 }));
  }

  function jump(time: number) {
    lastTick.current = null;
    setCue(null);
    setFollow(null);
    setPlayhead(time);
    setSeek((s) => ({ time, id: (s?.id ?? 0) + 1 }));
  }

  function focusClip(clip: Clip) {
    setFocused(clip.id);
    jump(clip.recordedAt);
  }

  function seekTimeline(time: number) {
    setSelection(null);
    setArtist('');
    jump(time);
    const covering = scoped.find((c) => time >= c.recordedAt && time < c.recordedAt + c.durationMs);
    if (covering) setFocused(covering.id);
  }

  function pickArtist(id: string) {
    setArtist(id);
    const slot = slots.find((s) => s.id === id);
    setSelection(slot && slot.endsAt > slot.startsAt ? { from: slot.startsAt, to: slot.endsAt } : null);
    if (slot) jump(slot.startsAt);
  }

  function pickPrompt(value: string) {
    // Stay on the night on screen, even when it came from the linked prompt.
    setNight(night);
    setPromptId(value);
    linkPrompt(value);
  }

  function pickNight(value: string) {
    setNight(value);
    linkPrompt('');
    setSeek(null);
    setFollow(null);
    setStage('');
    setArtist('');
    setPromptId('');
    setSelection(null);
    setZoom(undefined);
    setPlayhead(null);
    setFocused(null);
  }

  async function mark(status: ClipPatchRequest['status']) {
    try {
      for (const clip of picked) {
        const updated = await request<Clip>(key, `/clips/${encodeURIComponent(clip.id)}`, { status }, 'PATCH');
        setClips((list) => upsert(list, updated));
      }
      setChecked(new Set());
      setError('');
    } catch (e) {
      fail(e as Error);
    }
  }

  /** Keep or reject the open clip, then move on, as Lightroom's auto-advance does. */
  async function flag(status: ClipPatchRequest['status']) {
    const clip = focusedClip;
    if (!clip) return;
    try {
      const updated = await request<Clip>(key, `/clips/${encodeURIComponent(clip.id)}`, { status }, 'PATCH');
      setClips((list) => upsert(list, updated));
      setError('');
      step(1);
    } catch (e) {
      fail(e as Error);
    }
  }

  function step(by: number) {
    if (!shown.length) return;
    const at = shown.findIndex((c) => c.id === focused);
    const next = shown[at < 0 ? 0 : Math.min(shown.length - 1, Math.max(0, at + by))];
    if (next && next.id !== focused) focusClip(next);
  }

  // Read by the key handler, which is set up once.
  const keys = useRef({ step, flag, setSync, setZoom, view, full, setHelp, setSelection, togglePick, toggleDiscard, focused });
  keys.current = { step, flag, setSync, setZoom, view, full, setHelp, setSelection, togglePick, toggleDiscard, focused };
  useEffect(() => {
    const press = (e: KeyboardEvent) => {
      const typing = e.target instanceof Element && e.target.closest('input, select, textarea');
      if (e.ctrlKey || e.metaKey || e.altKey || typing) return;
      const k = keys.current;
      const player = (document.getElementById('clip-player') ?? document.getElementById('master-player')) as HTMLVideoElement | null;
      const zoom = (factor: number) => k.view && k.full && k.setZoom(within(scaled(k.view, factor), k.full));
      const actions: Record<string, () => void> = {
        ' ': () => player && (player.paused ? void player.play().catch(() => {}) : player.pause()),
        ArrowRight: () => k.step(1),
        ArrowLeft: () => k.step(-1),
        p: () => void k.flag('kept'),
        x: () => void k.flag('rejected'),
        s: () => k.setSync((on) => !on),
        a: () => k.focused && k.togglePick(k.focused),
        d: () => k.focused && k.toggleDiscard(k.focused),
        '=': () => zoom(0.5),
        '+': () => zoom(0.5),
        '-': () => zoom(2),
        '\\': () => k.setZoom(null),
        '?': () => k.setHelp((on) => !on),
        Escape: () => { k.setHelp(false); k.setSelection(null); },
      };
      const action = actions[e.key.length === 1 ? e.key.toLowerCase() : e.key] ?? actions[e.key];
      if (!action) return;
      // Space on a focused button would also click it.
      e.preventDefault();
      action();
    };
    window.addEventListener('keydown', press);
    return () => window.removeEventListener('keydown', press);
  }, []);

  const check = (id: string) =>
    setChecked((set) => {
      const next = new Set(set);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  const checkMany = (ids: string[], on: boolean) =>
    setChecked((set) => {
      const next = new Set(set);
      for (const id of ids) on ? next.add(id) : next.delete(id);
      return next;
    });

  // Name the act that fills most of the selection.
  const overlap = (s: ScheduleSlot) =>
    selection ? Math.min(s.endsAt, selection.to) - Math.max(s.startsAt, selection.from) : 0;
  const slotInView = nightSlots
    .filter((s) => (!stage || s.stage === stage) && overlap(s) > 0)
    .sort((a, b) => overlap(b) - overlap(a))[0];
  const title = selection
    ? [`${hourMinute(selection.from)}–${hourMinute(selection.to)}`, slotInView?.stage, slotInView?.artist]
      .filter(Boolean)
      .join(' · ')
    : span
      ? `In view · ${clock(span.from)}–${clock(span.to)}`
      : 'Whole night';

  return (
    <Shell
      title="Editor"
      now={now}
      live={live}
      error={error}
      actions={
        <button
          type="button"
          onClick={() => setHelp(!help)}
          aria-expanded={help}
          aria-label="Help"
          title="Help and shortcuts (?)"
          className={`grid size-9 place-items-center rounded-full border text-sm font-bold ${help ? 'border-accent bg-accent text-base' : 'border-line hover:border-ink'}`}
        >
          ?
        </button>
      }
    >
      <main className="flex-1 space-y-4 p-5">
        <div className="flex flex-wrap gap-2">
          <Pick label="Night" value={night} onChange={pickNight}>
            {nights.map((n) => <option key={n} value={n}>{n}</option>)}
          </Pick>
          <Pick label="Stage" value={stage} onChange={(v) => { setStage(v); setArtist(''); setSelection(null); }}>
            <option value="">All</option>
            {stages.map((s) => <option key={s} value={s}>{s}</option>)}
          </Pick>
          <Pick label="Artist" value={artist} onChange={pickArtist}>
            <option value="">All</option>
            {nightSlots.filter((s) => !stage || s.stage === stage).map((s) => (
              <option key={s.id} value={s.id}>{s.artist} · {hourMinute(s.startsAt)}{s.endsAt > s.startsAt && `–${hourMinute(s.endsAt)}`}</option>
            ))}
          </Pick>
          <Pick label="Trigger" value={promptId} onChange={pickPrompt}>
            <option value="">All</option>
            {nightPrompts.map((p) => <option key={p.promptId} value={p.promptId}>{clock(p.showAt)} · {p.kind === 'key' ? 'Key moment' : 'Random'}</option>)}
          </Pick>
          <SoundSwitch value={sound} onChange={chooseSound} />
        </div>

        <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
          <MasterMonitor
            segments={segments}
            seek={seek}
            follow={sync && focusedClip ? follow : null}
            now={now}
            onTime={masterTime}
            onLive={() => {
              setSeek(null);
              setFollow(null);
              if (sync) setFocused(null);
            }}
            sound={sound === 'master'}
            actions={<AddStageVideo accessKey={key} clips={nightClips} segments={segments} onError={setError} />}
            onScrub={(time) => {
              lastTick.current = null;
              setCue(null);
              setPlayhead(time);
              setScrub((s) => ({ time, id: (s?.id ?? 0) + 1 }));
              // The feed left the open clip's moment: close the clip, as with Sync it no longer matches.
              const open = clips.find((c) => c.id === focused);
              if (sync && open && (time < open.recordedAt || time > open.recordedAt + open.durationMs)) setFocused(null);
            }}
          />
          <SyncToggle on={sync} onChange={setSync} />
          <ClipMonitor
            clip={focusedClip}
            author={focusedClip ? author(focusedClip) : null}
            seek={seek}
            cue={cue}
            scrub={sync ? scrub : null}
            sync={sync}
            covered={!focusedClip || feedPosition(segments, follow?.time ?? focusedClip.recordedAt) !== null}
            sound={sound === 'clip'}
            onPlayback={setFollow}
          />
        </div>

        {view && full ? (
          <Timeline
            view={view}
            full={full}
            focused={focused}
            stages={stage ? [stage] : stages}
            slots={nightSlots}
            prompts={nightPrompts}
            segments={nightSegments}
            clips={scoped}
            playhead={playhead}
            selection={selection}
            onSeek={seekTimeline}
            onSelect={(range) => { setSelection(range); setArtist(''); }}
            onZoom={setZoom}
            onFocus={focusClip}
          />
        ) : (
          <p className="text-muted">Nothing on the timeline yet.</p>
        )}

        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <div className="mb-2 flex flex-wrap items-center gap-3">
              <button type="button" onClick={toggleBin} aria-expanded={binOpen} aria-label={binOpen ? 'Collapse the clips' : 'Expand the clips'} className="text-muted hover:text-accent">
                <span className={`inline-block transition-transform ${binOpen ? 'rotate-90' : ''}`}>▸</span>
              </button>
              <div role="tablist" aria-label="Clips" className="flex gap-1 rounded-full border border-line p-1 text-sm font-bold">
                {BINS.map((which) => (
                  <button
                    key={which}
                    type="button"
                    role="tab"
                    aria-selected={bin === which}
                    onClick={() => showBin(which)}
                    className={`rounded-full px-4 py-1.5 ${bin === which ? (which === 'discarded' ? 'bg-danger text-base' : 'bg-accent text-base') : 'text-muted hover:text-ink'}`}
                  >
                    {which === 'selected' ? `Selected · ${pickedCount}` : which === 'library' ? `Library · ${kept.length}` : `Discarded · ${discardedCount}`}
                  </button>
                ))}
              </div>
              <span role="status" className="text-sm text-muted tabular-nums">{picked.length} checked</span>
            </div>
            {bin === 'selected' ? (
              <p className="text-sm text-muted">The clips you work with. Add more from the Library with + or A.</p>
            ) : bin === 'discarded' ? (
              <p className="text-sm text-muted">Clips you put aside. They stay out of the Library; ↺ or D brings one back.</p>
            ) : (
            <p className="text-sm text-muted">
              <span className="text-ink">{title}</span> · {shown.length} of {kept.length} clips
              {zoomed && !selection && (
                <button type="button" className="ml-3 text-accent" onClick={() => setZoom(null)}>
                  Whole night
                </button>
              )}
              {selection && (
                <button type="button" className="ml-3 text-accent" onClick={() => { setSelection(null); setArtist(''); }}>
                  Clear selection
                </button>
              )}
            </p>
            )}
          </div>
          {binOpen && <div className="flex flex-wrap gap-2">
            <Pick label="Status" value={status} onChange={(v) => setStatus(v as ClipStatus | '')}>
              <option value="">All</option>
              <option value="uploaded">New</option>
              <option value="review">Review</option>
              <option value="kept">Kept</option>
              <option value="rejected">Rejected</option>
            </Pick>
            <Pick label="Timing" value={timing} onChange={(v) => setTiming(v as '' | 'onTime' | 'late')}>
              <option value="">All</option>
              <option value="onTime">On time</option>
              <option value="late">Late</option>
            </Pick>
            <Pick label="Sort" value={sort} onChange={(v) => setSort(v as Sort)}>
              <option value="time">Time</option>
              <option value="brightness">Brightness</option>
              <option value="duration">Length</option>
            </Pick>
            <input
              type="search"
              className={`${control} text-sm`}
              placeholder="Search"
              aria-label="Search descriptions and tags"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>}
        </div>

        {binOpen && (
          <section aria-label="User clips">
            <ClipGrid
              clips={shown}
              focused={focused}
              checked={checked}
              picks={picks}
              discards={discards}
              author={author}
              moment={bin === 'library' ? moment : undefined}
              empty={
                bin === 'selected' ? 'Nothing selected yet. In the Library, press + on a clip, or open it and press A.'
                : bin === 'discarded' ? 'Nothing discarded. In the Library, press ✕ on a clip, or open it and press D.'
                : undefined
              }
              onCheck={check}
              onCheckMany={checkMany}
              onPick={togglePick}
              onDiscard={toggleDiscard}
              onDiscardMany={(ids) => setDiscarded(ids, true)}
              onFocus={focusClip}
            />
            {picked.length > 0 && (
              <div role="group" aria-label="Checked clip actions" className="sticky bottom-3 z-10 mt-3 ml-auto flex w-fit flex-wrap justify-end gap-2 drop-shadow-lg">
                <button
                  type="button"
                  className="h-11 rounded-full border border-line bg-panel px-3 sm:px-4 text-sm"
                  onClick={() => {
                    const ids = picked.map((c) => c.id);
                    if (bin === 'discarded') setDiscarded(ids, false);
                    else setPicked(ids, bin === 'library');
                    setChecked(new Set());
                  }}
                >
                  {bin === 'library' ? 'Add to Selected' : bin === 'selected' ? 'Remove from Selected' : 'Restore'}
                </button>
                {bin !== 'discarded' && (
                  <button
                    type="button"
                    className="h-11 rounded-full border border-line bg-panel px-3 sm:px-4 text-sm"
                    onClick={() => {
                      setDiscarded(picked.map((c) => c.id), true);
                      setChecked(new Set());
                    }}
                  >
                    Discard
                  </button>
                )}
                <button
                  type="button"
                  className="h-11 rounded-full bg-live px-3 sm:px-6 text-sm font-bold text-base"
                  onClick={() => mark('kept')}
                >
                  Keep
                </button>
                <button
                  type="button"
                  className="h-11 rounded-full border border-danger bg-panel px-3 sm:px-6 text-sm font-bold text-danger"
                  onClick={() => mark('rejected')}
                >
                  Reject
                </button>
              </div>
            )}
          </section>
        )}
      </main>

      {help && <Help onClose={() => setHelp(false)} />}
    </Shell>
  );
}

function SoundSwitch({ value, onChange }: { value: Sound; onChange: (next: Sound) => void }) {
  return (
    <div role="group" aria-label="Sound from" className="flex items-center gap-1 rounded-full border border-line bg-panel py-1 pr-1 pl-4 text-sm">
      <span className="mr-1">Sound</span>
      {(['master', 'clip'] as const).map((which) => (
        <button
          key={which}
          type="button"
          aria-pressed={value === which}
          title={which === 'master' ? 'Hear the stage camera' : 'Hear the phone clip'}
          className={`rounded-full px-3 py-1 ${value === which ? 'bg-accent font-bold text-base' : 'text-muted hover:text-ink'}`}
          onClick={() => onChange(which)}
        >
          {which === 'master' ? 'Master' : 'Clip'}
        </button>
      ))}
    </div>
  );
}

function Pick(props: { label: string; value: string; onChange: (value: string) => void; children: ReactNode }) {
  return (
    <label className={`${control} flex items-center gap-2 text-sm`}>
      {props.label}
      <select
        className="max-w-72 bg-panel text-muted"
        value={props.value}
        onChange={(e) => props.onChange(e.target.value)}
      >
        {props.children}
      </select>
    </label>
  );
}

const SHORTCUTS: [string, string][] = [
  ['Space', 'Play or pause'],
  ['← →', 'Previous or next clip'],
  ['P', 'Keep, then next clip'],
  ['X', 'Reject, then next clip'],
  ['A', 'Add the open clip to Selected, or take it out'],
  ['D', 'Discard the open clip, or restore it'],
  ['S', 'Sync on or off'],
  ['+  −', 'Zoom the timeline in or out'],
  ['\\', 'Whole night'],
  ['Ctrl + wheel', 'Zoom at the pointer'],
  ['Esc', 'Clear the selection, close this panel'],
  ['?', 'Open or close this panel'],
];

const GUIDE: { title: string; points: string[] }[] = [
  {
    title: 'Watch',
    points: [
      'Left: the stage camera. Right: the clip you picked.',
      'The Sync button between them links the two. On (arrows both ways): playing a clip plays the stage feed from the same moment, and pausing the clip pauses it. Off (arrows cut): each plays on its own.',
      '● LIVE shows while the stage camera is sending; click it to get back to the newest footage. Download saves the open clip.',
      'With no stage footage yet, the sample concert video stands in as the master feed. + Add stage video uploads a real one.',
    ],
  },
  {
    title: 'Find',
    points: [
      'Night, Stage, Artist and Trigger narrow everything below. Picking an artist selects their set; picking a trigger shows only the clips filmed for that notification.',
      'Timeline: click to jump, drag to select a stretch. The grid then shows only that stretch.',
      'Zoom in to see each clip as a block: blue to review, green kept, red rejected. Click one to open it.',
      'Status, Timing, Sort and Search filter the grid. Hover a card to skim through it.',
      'Library holds every clip not discarded, grouped by the trigger it was filmed for. A moment shows 8 clips; Show more opens the rest.',
      'Selected holds the ones you picked with + (or A); Discarded the ones you put aside with ✕ (or D). Click any card to preview it.',
      'At a key moment, pick the best angles with +, then Discard the other … clears the rest of that moment in one go.',
    ],
  },
  {
    title: 'Review',
    points: [
      'One at a time: open a clip, press P to keep or X to reject; the next clip opens.',
      'Many at once: tick the cards, then Keep or Reject at the bottom.',
      'The automatic check rejects black or very short clips. With an AI key, it also judges the rest.',
    ],
  },
];

function Help({ onClose }: { onClose: () => void }) {
  return (
    <aside
      className="fixed inset-y-0 right-0 z-30 w-full max-w-sm overflow-y-auto border-l border-line bg-panel p-5 shadow-2xl"
      aria-label="Editor help"
    >
      <div className="mb-4 flex items-center justify-between">
        <h2 className="text-lg font-bold">How the editor works</h2>
        <button type="button" className="text-muted hover:text-ink" onClick={onClose} aria-label="Close help">✕</button>
      </div>
      {GUIDE.map((part) => (
        <section key={part.title} className="mb-5">
          <h3 className={heading}>{part.title}</h3>
          <ul className="list-disc space-y-1.5 pl-4 text-sm text-muted">
            {part.points.map((point) => <li key={point}>{point}</li>)}
          </ul>
        </section>
      ))}
      <h3 className={heading}>Keyboard</h3>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
        {SHORTCUTS.map(([keys, what]) => (
          <div key={keys} className="contents">
            <dt><kbd className="rounded border border-line px-1.5 py-0.5 text-xs">{keys}</kbd></dt>
            <dd className="text-muted">{what}</dd>
          </div>
        ))}
      </dl>
    </aside>
  );
}
