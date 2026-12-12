// Analytics in plain words: a few big numbers, each with one short sentence that says what it
// means, then the busiest moments and the most filmed artists. Built for anyone on the team or
// at the festival office, so no jargon. Everything comes from data the server already has.
import type { Clip, ScheduleResponse, ScheduleSlot } from '@pulse/shared';
import { useEffect, useMemo, useState } from 'react';
import { request } from './api';
import { Hotspots } from './hotspots/Hotspots';
import { usePanel } from './panel';
import { card, clock, heading, Shell, useAccessKey, useServerNow } from './ui';

/** Clips are grouped into blocks of this many minutes for "Busiest moments". */
const BLOCK_MIN = 5;
/** The chart always spans at least this many blocks: an hour. */
const MIN_BLOCKS = 12;

export function Analytics() {
  const key = useAccessKey();
  const now = useServerNow(key);
  const { devices, prompts, clips, live, error } = usePanel(key);
  const [slots, setSlots] = useState<ScheduleSlot[]>([]);
  useEffect(() => {
    if (key) request<ScheduleResponse>(key, '/schedule').then(setSlots).catch(() => {});
  }, [key]);

  const people = devices.filter((d) => d.joined && d.role === 'attendee').length;
  const usable = clips.filter((c) => c.status !== 'rejected').length;
  const asked = clips.filter((c) => c.promptId);
  const onTime = asked.filter((c) => !c.late).length;
  const own = clips.length - asked.length;

  // Out of everyone who got an alert, how many filmed for it.
  const sent = prompts.reduce((n, p) => n + p.counts.sent, 0);
  const filmedForAlert = prompts.reduce((n, p) => n + new Set(clips.filter((c) => c.promptId === p.promptId).map((c) => c.deviceId)).size, 0);
  const arrived = prompts.reduce((n, p) => n + p.counts.receivedBeforeShowAt, 0);

  return (
    <Shell title="Analytics" now={now} live={live} error={error}>
      <main className="mx-auto w-full max-w-6xl space-y-8 p-6">
        <p className="text-muted">
          What happened so far, in simple numbers. It updates by itself.
        </p>

        <section aria-labelledby="numbers" className="grid grid-cols-[repeat(auto-fill,minmax(14rem,1fr))] gap-4">
          <h2 id="numbers" className="sr-only">The main numbers</h2>
          <Tile value={people} label="People taking part" note="Phones that said yes to Pulse." />
          <Tile value={clips.length} label="Videos filmed" note="Every short video sent to us." />
          <Tile
            value={outOf10(filmedForAlert, sent)}
            label="Filmed when asked"
            note={sent ? `Out of 10 people who got an alert, this many filmed. (${filmedForAlert} of ${sent})` : 'No alerts sent yet.'}
          />
          <Tile
            value={percent(onTime, asked.length)}
            label="Filmed on time"
            note={asked.length ? `Started filming within 10 seconds of the alert. (${onTime} of ${asked.length})` : 'No videos from alerts yet.'}
          />
          <Tile
            value={percent(usable, clips.length)}
            label="Good videos"
            note={clips.length ? `Not too dark, not blurry, not empty. (${usable} of ${clips.length})` : 'No videos yet.'}
          />
          <Tile
            value={percent(arrived, sent)}
            label="Alerts that arrived in time"
            note={sent ? `Reached the phone before the countdown ended. (${arrived} of ${sent})` : 'No alerts sent yet.'}
          />
          <Tile
            value={own}
            label="Filmed without an alert"
            note="People who pressed the camera button on their own. A sign that something exciting was happening."
          />
        </section>

        <Hotspots prompts={prompts} clips={clips} now={now} />
        <Busiest clips={clips} />
        <Artists clips={clips} slots={slots} />
      </main>
    </Shell>
  );
}

function Tile({ value, label, note }: { value: number | string; label: string; note: string }) {
  return (
    <div className={`${card} p-5`}>
      <p className="text-sm font-bold text-muted">{label}</p>
      <p className="my-1 text-5xl font-black tabular-nums">{value}</p>
      <p className="text-sm text-muted">{note}</p>
    </div>
  );
}

function percent(part: number, whole: number): string {
  return whole ? `${Math.round((part / whole) * 100)}%` : '—';
}

function outOf10(part: number, whole: number): string {
  return whole ? `${Math.round((part / whole) * 10)} of 10` : '—';
}

/** Videos per 5-minute block, for the last 3 hours with videos. A taller bar means more people filming. */
function Busiest({ clips }: { clips: Clip[] }) {
  const blocks = useMemo(() => {
    if (!clips.length) return [];
    const size = BLOCK_MIN * 60_000;
    const last = Math.max(...clips.map((c) => c.recordedAt));
    const from = Math.floor((last - 3 * 3_600_000) / size) * size;
    const counts = new Map<number, number>();
    for (const c of clips) {
      if (c.recordedAt < from) continue;
      const at = Math.floor(c.recordedAt / size) * size;
      counts.set(at, (counts.get(at) ?? 0) + 1);
    }
    // At least an hour across, so one busy block is one bar, not the whole chart.
    const end = Math.floor(last / size) * size;
    const first = Math.min(...counts.keys(), end - (MIN_BLOCKS - 1) * size);
    const list: { at: number; count: number }[] = [];
    for (let at = first; at <= end; at += size) list.push({ at, count: counts.get(at) ?? 0 });
    return list;
  }, [clips]);

  const max = Math.max(1, ...blocks.map((b) => b.count));
  const top = [...blocks].sort((a, b) => b.count - a.count).filter((b) => b.count > 0).slice(0, 3);

  return (
    <section aria-labelledby="busiest" className={`${card} p-5`}>
      <h2 id="busiest" className={heading}>Busiest moments</h2>
      <p className="mb-4 text-sm text-muted">
        How many videos were filmed in each {BLOCK_MIN} minutes. A taller bar means more people were filming at the same time.
      </p>
      {blocks.length ? (
        <>
          <div className="flex h-40 items-end gap-0.5 border-b border-line" role="img" aria-label={`Videos per ${BLOCK_MIN} minutes`}>
            {blocks.map((b) => (
              <div
                key={b.at}
                className="group relative flex h-full flex-1 items-end"
                title={`${hm(b.at)}: ${b.count} ${b.count === 1 ? 'video' : 'videos'}`}
              >
                <div
                  className="w-full rounded-t bg-accent group-hover:opacity-80"
                  style={{ height: b.count ? `${(b.count / max) * 100}%` : 0, minHeight: b.count ? 3 : 0 }}
                />
              </div>
            ))}
          </div>
          <div className="mt-1 flex justify-between text-xs tabular-nums text-muted">
            <span>{hm(blocks[0].at)}</span>
            <span>{hm(blocks[blocks.length - 1].at)}</span>
          </div>
          <p className="mt-4 text-sm">
            <span className="font-bold">Top moments: </span>
            {top.map((b, i) => (
              <span key={b.at}>
                {i > 0 && ' · '}
                {hm(b.at)} ({b.count} {b.count === 1 ? 'video' : 'videos'})
              </span>
            ))}
          </p>
          <Table rows={top.map((b) => [hm(b.at), String(b.count)])} head={['Time', 'Videos']} caption="Top moments as a table" />
        </>
      ) : (
        <p className="text-muted">No videos yet.</p>
      )}
    </section>
  );
}

/** Videos filmed during each artist's set, from the timetable. */
function Artists({ clips, slots }: { clips: Clip[]; slots: ScheduleSlot[] }) {
  const rows = useMemo(
    () =>
      slots
        .map((s) => ({
          slot: s,
          count: clips.filter((c) => c.recordedAt >= s.startsAt && c.recordedAt < s.endsAt).length,
        }))
        .filter((r) => r.count > 0)
        .sort((a, b) => b.count - a.count)
        .slice(0, 6),
    [clips, slots],
  );
  const max = Math.max(1, ...rows.map((r) => r.count));

  return (
    <section aria-labelledby="artists" className={`${card} p-5`}>
      <h2 id="artists" className={heading}>Most filmed artists</h2>
      <p className="mb-4 text-sm text-muted">How many videos were filmed while each artist was playing.</p>
      {rows.length ? (
        <ul className="space-y-3">
          {rows.map(({ slot, count }) => (
            <li key={slot.id} title={`${slot.artist}, ${slot.stage}: ${count} videos`}>
              <div className="mb-1 flex justify-between gap-3 text-sm">
                <span className="truncate font-bold">{slot.artist} <span className="font-normal text-muted">· {slot.stage}, {hm(slot.startsAt)}</span></span>
                <span className="tabular-nums">{count}</span>
              </div>
              <div className="h-2 rounded-full bg-surface-2">
                <div className="h-2 rounded-full bg-accent" style={{ width: `${(count / max) * 100}%` }} />
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-muted">{slots.length ? 'No videos during any set yet.' : 'No timetable yet. Add one to see artists here.'}</p>
      )}
    </section>
  );
}

function Table({ head, rows, caption }: { head: string[]; rows: string[][]; caption: string }) {
  return (
    <details className="mt-3 text-sm">
      <summary className="cursor-pointer text-muted">Show as a table</summary>
      <table className="mt-2 tabular-nums">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>{head.map((h) => <th key={h} className="pr-6 text-left text-muted">{h}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((r) => <tr key={r.join()}>{r.map((v, i) => <td key={i} className="pr-6">{v}</td>)}</tr>)}
        </tbody>
      </table>
    </details>
  );
}

const hm = (ms: number) => clock(ms).slice(0, 5);
