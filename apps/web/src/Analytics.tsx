// Analytics in plain words, live: a few big numbers, each with one short sentence that says what
// it means, then where people film, the busiest moments and the most filmed artists. One time
// filter at the top sets what every part shows. Built for anyone on the team or at the festival
// office, so no jargon. For the jury presentation the whole page runs on a sample festival night
// (sampleNight.ts) that carries on live while the page is open, not on the server's data.
import type { Clip, ScheduleSlot } from '@pulse/shared';
import { useMemo, useState } from 'react';
import { blockFor, busyBlocks } from './busy';
import { demoNight } from './sampleNight';
import { Hotspots } from './hotspots/Hotspots';
import { usePanel } from './panel';
import { card, clock, heading, Shell, useAccessKey, useServerNow } from './ui';

const WINDOWS = [
  { id: '10', label: 'Last 10 min', words: 'the last 10 minutes', minutes: 10 },
  { id: '30', label: 'Last 30 min', words: 'the last 30 minutes', minutes: 30 },
  { id: '60', label: 'Last hour', words: 'the last hour', minutes: 60 },
  { id: 'night', label: 'Tonight', words: 'tonight', minutes: null },
] as const;
type WindowId = (typeof WINDOWS)[number]['id'];

export function Analytics() {
  const key = useAccessKey();
  const now = useServerNow(key);
  const { error } = usePanel(key);
  const [windowId, setWindowId] = useState<WindowId>('10');
  const win = WINDOWS.find((w) => w.id === windowId)!;

  // The sample night is made once, around the moment the page opened, and then plays on.
  const [opened] = useState(() => Math.floor(now / 60_000) * 60_000);
  const night = useMemo(() => demoNight(opened), [opened]);
  const second = Math.floor(now / 1000) * 1000;
  const from = win.minutes ? second - win.minutes * 60_000 : night.startsAt;
  const { prompts, clips } = useMemo(
    () => ({
      prompts: night.prompts.filter((p) => p.createdAt >= from && p.createdAt <= second),
      clips: night.clips.filter((c) => c.recordedAt >= from && c.recordedAt <= second),
    }),
    [night, from, second],
  );

  const usable = clips.filter((c) => c.status !== 'rejected').length;
  const asked = clips.filter((c) => c.promptId);
  const onTime = asked.filter((c) => !c.late).length;
  const own = clips.length - asked.length;
  // Out of everyone who got an alert, how many filmed for it.
  const sent = prompts.reduce((n, p) => n + p.counts.sent, 0);
  const fired = new Set(prompts.map((p) => p.promptId));
  const filmedForAlert = new Set(asked.filter((c) => fired.has(c.promptId)).map((c) => `${c.promptId}/${c.deviceId}`)).size;
  const arrived = prompts.reduce((n, p) => n + p.counts.receivedBeforeShowAt, 0);
  const n = (v: number) => v.toLocaleString('en-US');

  return (
    <Shell title="Analytics" now={now} error={error}>
      <main className="mx-auto w-full max-w-6xl space-y-8 p-6">
        <div className="top-16 z-[5] -mx-6 flex flex-wrap items-center gap-x-5 gap-y-2 bg-base/80 px-6 py-3 backdrop-blur-xl md:sticky">
          <div role="group" aria-label="Time window" className="flex gap-1 rounded-full border border-line bg-panel p-1 text-sm font-bold">
            {WINDOWS.map((w) => (
              <button
                key={w.id}
                type="button"
                aria-pressed={windowId === w.id}
                onClick={() => setWindowId(w.id)}
                className={`rounded-full px-4 py-1.5 ${windowId === w.id ? 'bg-accent text-base' : 'text-muted hover:text-ink'}`}
              >
                {w.label}
              </button>
            ))}
          </div>
          <p className="flex min-w-0 items-center gap-3 text-muted">
            <span className="flex items-center gap-2 font-bold text-live">
              <span className="size-2.5 animate-pulse rounded-full bg-live" aria-hidden /> Live
            </span>
            {/* The same words for every choice, so nothing moves when the choice changes. */}
            <span>What is happening at the festival. Everything below follows the time you pick.</span>
          </p>
        </div>

        <section aria-labelledby="numbers" className="grid grid-cols-[repeat(auto-fill,minmax(14rem,1fr))] gap-4">
          <h2 id="numbers" className="sr-only">The main numbers</h2>
          <Tile value={n(night.people)} label="People taking part" note="Phones on site that said yes to Pulse." />
          <Tile value={n(clips.length)} label="Videos filmed" note="Every short video sent to us in this time." />
          <Tile
            value={outOf10(filmedForAlert, sent)}
            label="Filmed when asked"
            note={sent ? `Out of 10 people who got an alert, this many filmed. (${n(filmedForAlert)} of ${n(sent)})` : 'No alerts sent in this time.'}
          />
          <Tile
            value={percent(onTime, asked.length)}
            label="Filmed on time"
            note={asked.length ? `Started filming within 10 seconds of the alert. (${n(onTime)} of ${n(asked.length)})` : 'No videos from alerts in this time.'}
          />
          <Tile
            value={percent(usable, clips.length)}
            label="Good videos"
            note={clips.length ? `Not too dark, not blurry, not empty. (${n(usable)} of ${n(clips.length)})` : 'No videos in this time.'}
          />
          <Tile
            value={percent(arrived, sent)}
            label="Alerts that arrived in time"
            note={sent ? `Reached the phone before the countdown ended. (${n(arrived)} of ${n(sent)})` : 'No alerts sent in this time.'}
          />
          <Tile
            value={n(own)}
            label="Filmed without an alert"
            note="People who pressed the camera button on their own. A sign that something exciting was happening."
          />
          <Tile value={n(prompts.length)} label="Alerts sent" note="Moments the crowd was asked to film in this time." />
        </section>

        <Hotspots prompts={prompts} clips={clips} from={from} now={second} words={win.words} />
        <Busiest clips={clips} from={from} to={second} />
        <Artists clips={clips} slots={night.slots} from={from} now={second} />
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

/** Videos per block of time across the chosen window. A taller bar means more people filming. */
function Busiest({ clips, from, to }: { clips: Clip[]; from: number; to: number }) {
  const size = blockFor(to - from);
  const blocks = useMemo(() => busyBlocks(clips.map((c) => c.recordedAt), from, to, size), [clips, from, to, size]);
  const max = Math.max(1, ...blocks.map((b) => b.count));
  const top = [...blocks].sort((a, b) => b.count - a.count).filter((b) => b.count > 0).slice(0, 3);
  const each = size === 60_000 ? 'minute' : `${size / 60_000} minutes`;

  return (
    <section aria-labelledby="busiest" className={`${card} p-5`}>
      <h2 id="busiest" className={heading}>Busiest moments</h2>
      <p className="mb-4 text-sm text-muted">
        How many videos were filmed each {each}. A taller bar means more people were filming at the same time.
      </p>
      <div className="flex h-40 items-end gap-0.5 border-b border-line" role="img" aria-label={`Videos per ${each}`}>
        {blocks.map((b) => (
          <div
            key={b.at}
            className="group relative flex h-full flex-1 items-end"
            title={`${hm(b.at)}: ${b.count} ${b.count === 1 ? 'video' : 'videos'}`}
          >
            <div
              className="w-full rounded-t bg-accent transition-[height] duration-500 group-hover:opacity-80"
              style={{ height: b.count ? `${(b.count / max) * 100}%` : 0, minHeight: b.count ? 3 : 0 }}
            />
          </div>
        ))}
      </div>
      <div className="mt-1 flex justify-between text-xs tabular-nums text-muted">
        <span>{hm(blocks[0]?.at ?? from)}</span>
        <span>now</span>
      </div>
      {top.length ? (
        <>
          <p className="mt-4 text-sm">
            <span className="font-bold">Top moments: </span>
            {top.map((b, i) => (
              <span key={b.at}>
                {i > 0 && ' · '}
                {hm(b.at)} ({b.count.toLocaleString('en-US')} {b.count === 1 ? 'video' : 'videos'})
              </span>
            ))}
          </p>
          <Table rows={top.map((b) => [hm(b.at), String(b.count)])} head={['Time', 'Videos']} caption="Top moments as a table" />
        </>
      ) : (
        <p className="mt-4 text-sm text-muted">No videos in this time.</p>
      )}
    </section>
  );
}

/** Videos filmed during each artist's set, within the chosen window. */
function Artists({ clips, slots, from, now }: { clips: Clip[]; slots: ScheduleSlot[]; from: number; now: number }) {
  const rows = useMemo(
    () =>
      slots
        .filter((s) => s.startsAt <= now && s.endsAt >= from)
        .map((s) => ({
          slot: s,
          playing: s.startsAt <= now && now < s.endsAt,
          count: clips.filter((c) => c.recordedAt >= s.startsAt && c.recordedAt < s.endsAt).length,
        }))
        .filter((r) => r.count > 0)
        .sort((a, b) => b.count - a.count)
        .slice(0, 6),
    [clips, slots, from, now],
  );
  const max = Math.max(1, ...rows.map((r) => r.count));

  return (
    <section aria-labelledby="artists" className={`${card} p-5`}>
      <h2 id="artists" className={heading}>Most filmed artists</h2>
      <p className="mb-4 text-sm text-muted">How many videos were filmed while each artist was playing.</p>
      {rows.length ? (
        <ul className="space-y-3">
          {rows.map(({ slot, count, playing }) => (
            <li key={slot.id} title={`${slot.artist}, ${slot.stage}: ${count} videos`}>
              <div className="mb-1 flex justify-between gap-3 text-sm">
                <span className="truncate font-bold">
                  {slot.artist} <span className="font-normal text-muted">· {slot.stage}, {hm(slot.startsAt)}–{hm(slot.endsAt)}</span>
                  {playing && <span className="ml-2 rounded-full bg-live px-2 py-0.5 text-xs font-bold text-base">Playing now</span>}
                </span>
                <span className="tabular-nums">{count.toLocaleString('en-US')}</span>
              </div>
              <div className="h-2 rounded-full bg-surface-2">
                <div className="h-2 rounded-full bg-accent transition-[width] duration-500" style={{ width: `${(count / max) * 100}%` }} />
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-muted">No videos during any set in this time.</p>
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
