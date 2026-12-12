// The editor (mockups 8 and 12): monitors, timeline, clip grid, keep or reject.
import type {
  Clip, ClipPatchRequest, ClipStatus, PromptDetail, ScheduleResponse, ScheduleSlot, Segment,
} from '@pulse/shared';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { panelSocket, request } from '../api';
import { clock, control, heading, Shell, useAccessKey, useServerNow } from '../ui';
import { ClipGrid } from './ClipGrid';
import { ClipMonitor, MasterMonitor, type Follow, type Seek } from './Monitors';
import { Timeline } from './Timeline';
import { hourMinute, nightOf, playlistPosition, windowOf, type Range } from './time';

type Sort = 'time' | 'brightness' | 'duration';

const byStart = (a: Segment, b: Segment) => a.startedAt - b.startedAt || a.seq - b.seq;

function upsert<T extends { id: string }>(list: T[], item: T): T[] {
  return list.some((x) => x.id === item.id)
    ? list.map((x) => (x.id === item.id ? item : x))
    : [...list, item];
}

export function Editor() {
  const [key, setKey] = useAccessKey();
  const now = useServerNow(key);
  const [clips, setClips] = useState<Clip[]>([]);
  const [segments, setSegments] = useState<Segment[]>([]);
  const [slots, setSlots] = useState<ScheduleSlot[]>([]);
  const [prompts, setPrompts] = useState<PromptDetail[]>([]);
  const [live, setLive] = useState(false);
  const [error, setError] = useState('');

  const [nightChoice, setNight] = useState('');
  const [stage, setStage] = useState('');
  const [artist, setArtist] = useState('');
  const [promptId, setPromptId] = useState('');
  const [status, setStatus] = useState<ClipStatus | ''>('');
  const [timing, setTiming] = useState<'' | 'onTime' | 'late'>('');
  const [sort, setSort] = useState<Sort>('time');
  const [search, setSearch] = useState('');
  const [selection, setSelection] = useState<Range | null>(null);
  const [playhead, setPlayhead] = useState<number | null>(null);
  const [seek, setSeek] = useState<Seek | null>(null);
  const [sync, setSync] = useState(true);
  const [follow, setFollow] = useState<Follow | null>(null);
  const [focused, setFocused] = useState<string | null>(null);
  const [checked, setChecked] = useState<Set<string>>(new Set());

  const fail = useCallback((e: Error) => setError(e.message), []);

  // <video> and <img> cannot send headers, so the server also reads this cookie.
  useEffect(() => {
    document.cookie = `pulse_key=${encodeURIComponent(key)}; Path=/; SameSite=Strict`;
  }, [key]);

  const load = useCallback(() => {
    Promise.all([
      request<Clip[]>(key, '/clips'),
      request<Segment[]>(key, '/segments'),
      request<ScheduleResponse>(key, '/schedule'),
      request<PromptDetail[]>(key, '/prompts'),
    ])
      .then(([c, s, sl, p]) => {
        setClips(c);
        setSegments(s);
        setSlots(sl);
        setPrompts(p);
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
        else if (event.type === 'segment') setSegments((list) => upsert(list, event.segment).sort(byStart));
        else if (event.type === 'schedule' || event.type === 'prompt') load();
      },
    );
  }, [key, load]);

  const nights = [...new Set([
    ...slots.map((s) => s.night),
    ...segments.map((s) => nightOf(s.startedAt)),
    ...clips.map((c) => nightOf(c.recordedAt)),
  ])].sort();
  // Until one is picked, show the latest night that has anything filmed.
  const filmed = [...segments.map((s) => s.startedAt), ...clips.map((c) => c.recordedAt)];
  const night = nightChoice || (filmed.length ? nightOf(Math.max(...filmed)) : (nights.at(-1) ?? ''));

  const nightSlots = slots.filter((s) => s.night === night);
  const nightSegments = segments.filter((s) => nightOf(s.startedAt) === night);
  const nightClips = clips.filter((c) => nightOf(c.recordedAt) === night);
  const nightPrompts = prompts.filter((p) => nightOf(p.showAt) === night);
  const stages = [...new Set(nightSlots.map((s) => s.stage))].sort();
  const view = windowOf([
    ...nightSlots.map((s) => ({ from: s.startsAt, to: s.endsAt })),
    ...nightSegments.map((s) => ({ from: s.startedAt, to: s.startedAt + s.durationMs })),
    ...nightClips.map((c) => ({ from: c.recordedAt, to: c.recordedAt + c.durationMs })),
  ]);

  // A key moment's label is the stage it was fired for.
  const stagePrompts = new Set(nightPrompts.filter((p) => p.label === stage).map((p) => p.promptId));
  const scoped = nightClips.filter(
    (c) => (!stage || stagePrompts.has(c.promptId)) && (!promptId || c.promptId === promptId),
  );
  const words = search.trim().toLowerCase();
  const shown = scoped
    .filter(
      (c) =>
        (!selection || (c.recordedAt >= selection.from && c.recordedAt <= selection.to)) &&
        (!status || c.status === status) &&
        (!timing || c.late === (timing === 'late')) &&
        (!words || `${c.description ?? ''} ${c.tags.join(' ')}`.toLowerCase().includes(words)),
    )
    .sort((a, b) => {
      if (sort === 'brightness') return (b.brightness ?? -1) - (a.brightness ?? -1);
      if (sort === 'duration') return b.durationMs - a.durationMs;
      return a.recordedAt - b.recordedAt;
    });
  // Only what is on screen can be kept or rejected.
  const picked = shown.filter((c) => checked.has(c.id));
  const focusedClip = clips.find((c) => c.id === focused) ?? null;

  function jump(time: number) {
    setPlayhead(time);
    setSeek((s) => ({ time, id: (s?.id ?? 0) + 1 }));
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
    setSelection(slot ? { from: slot.startsAt, to: slot.endsAt } : null);
    if (slot) jump(slot.startsAt);
  }

  function pickNight(value: string) {
    setNight(value);
    setStage('');
    setArtist('');
    setPromptId('');
    setSelection(null);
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

  const check = (id: string) =>
    setChecked((set) => {
      const next = new Set(set);
      if (!next.delete(id)) next.add(id);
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
    : 'Whole night';

  return (
    <Shell title="Editor" accessKey={key} onKey={setKey} now={now} live={live} error={error}>
      <main className="flex-1 space-y-4 p-5">
        <div className="flex flex-wrap gap-2">
          <Pick label="Night" value={night} onChange={pickNight}>
            {nights.map((n) => <option key={n} value={n}>{n}</option>)}
          </Pick>
          <Pick label="Stage" value={stage} onChange={(v) => { setStage(v); setArtist(''); }}>
            <option value="">All</option>
            {stages.map((s) => <option key={s} value={s}>{s}</option>)}
          </Pick>
          <Pick label="Artist" value={artist} onChange={pickArtist}>
            <option value="">All</option>
            {nightSlots.filter((s) => !stage || s.stage === stage).map((s) => (
              <option key={s.id} value={s.id}>{s.artist} · {hourMinute(s.startsAt)}</option>
            ))}
          </Pick>
          <Pick label="Prompt" value={promptId} onChange={setPromptId}>
            <option value="">All</option>
            {nightPrompts.map((p) => <option key={p.promptId} value={p.promptId}>{clock(p.showAt)} · {p.label}</option>)}
          </Pick>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <MasterMonitor segments={segments} seek={seek} follow={sync ? follow : null} now={now} onTime={setPlayhead} />
          <ClipMonitor
            clip={focusedClip}
            seek={seek}
            sync={sync}
            covered={!focusedClip || playlistPosition(segments, focusedClip.recordedAt) !== null}
            onSync={setSync}
            onPlayback={setFollow}
          />
        </div>

        {view ? (
          <Timeline
            view={view}
            stages={stage ? [stage] : stages}
            slots={nightSlots}
            prompts={nightPrompts}
            segments={nightSegments}
            clips={scoped}
            playhead={playhead}
            selection={selection}
            onSeek={seekTimeline}
            onSelect={(range) => { setSelection(range); setArtist(''); }}
          />
        ) : (
          <p className="text-muted">Nothing on the timeline yet.</p>
        )}

        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className={`${heading} mb-1`}>{title}</h2>
            <p className="text-sm text-muted">
              {scoped.length} clips · {shown.length} shown
              {selection && (
                <button type="button" className="ml-3 text-accent" onClick={() => { setSelection(null); setArtist(''); }}>
                  Clear selection
                </button>
              )}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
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
          </div>
        </div>

        <ClipGrid
          clips={shown}
          focused={focused}
          checked={checked}
          onCheck={check}
          onFocus={(clip) => { setFocused(clip.id); jump(clip.recordedAt); }}
        />
      </main>

      <footer className="sticky bottom-0 flex items-center gap-3 border-t border-line bg-panel px-5 py-3">
        <span className="mr-auto text-muted">{picked.length} selected</span>
        <button
          type="button"
          className="h-11 rounded-full bg-live px-6 text-sm font-bold text-base disabled:opacity-50"
          disabled={!picked.length}
          onClick={() => mark('kept')}
        >
          Keep
        </button>
        <button
          type="button"
          className="h-11 rounded-full border border-danger px-6 text-sm font-bold text-danger disabled:opacity-50"
          disabled={!picked.length}
          onClick={() => mark('rejected')}
        >
          Reject
        </button>
      </footer>
    </Shell>
  );
}

function Pick(props: { label: string; value: string; onChange: (value: string) => void; children: ReactNode }) {
  return (
    <label className={`${control} flex items-center gap-2 text-sm`}>
      {props.label}
      <select
        className="max-w-48 bg-panel text-muted"
        value={props.value}
        onChange={(e) => props.onChange(e.target.value)}
      >
        {props.children}
      </select>
    </label>
  );
}
