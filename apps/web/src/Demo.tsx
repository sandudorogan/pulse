// The view for the projector during the buffer demo. It only watches: the master panel fires.
// One lane per phone runs from Fire to just past zero. A phone's simulated delay shows as a
// hatched stretch, its own countdown as pink, and every lane ends at the same zero line.
import type { Clip, Delivery, Device, PromptDetail } from '@pulse/shared';
import { usePanel } from './panel';
import { card, clock, Shell, useAccessKey, useServerNow } from './ui';

/** How long after zero the last prompt stays up before the view goes back to the phones. */
const HOLD_MS = 2 * 60_000;

export function Demo() {
  const [key, setKey] = useAccessKey();
  const now = useServerNow(key);
  const { devices, prompts, clips, live, error } = usePanel(key);
  const last = prompts[0];
  const phones = devices
    .filter((d) => d.role === 'attendee' && d.joined)
    .sort((a, b) => a.simDelayMs - b.simDelayMs || a.name.localeCompare(b.name));

  return (
    <Shell
      title="Demo view"
      // The key box shows only until the key is known, so the projector stays clean.
      accessKey={key ? undefined : ''}
      onKey={setKey}
      now={now}
      live={live}
      error={error}
    >
      {/* Centred top to bottom, so a projector shows no empty half. */}
      <main className="flex flex-1 flex-col justify-center gap-10 px-5 py-8 lg:gap-14 lg:px-12 lg:py-12">
        {last && now <= last.showAt + HOLD_MS ? (
          <Moment
            prompt={last}
            now={now}
            devices={devices}
            clips={clips.filter((c) => c.promptId === last.promptId)}
          />
        ) : (
          <Standby phones={phones} />
        )}
      </main>
    </Shell>
  );
}

const overline = 'text-sm font-bold uppercase tracking-widest text-muted lg:text-base';

function delayWords(ms: number) {
  return `${Number((ms / 1000).toFixed(1))} s`;
}

function Standby({ phones }: { phones: Device[] }) {
  return (
    <>
      <div>
        <p className={overline}>Festival Pulse · buffered trigger</p>
        <h2 className="mt-3 text-5xl font-extrabold tracking-tight lg:text-7xl">Ready to fire</h2>
        <p className="mt-4 max-w-3xl text-lg text-muted lg:text-2xl">
          {phones.length
            ? 'Each phone gets the command at a different moment. All of them count to the same zero.'
            : 'Waiting for phones to join.'}
        </p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {phones.map((d) => (
          <div key={d.id} className={`${card} p-6`}>
            <p className="text-2xl font-bold">{d.name}</p>
            <p className="mt-1 text-muted">
              {d.platform} ·{' '}
              <span className={d.connected ? 'text-live' : ''}>{d.connected ? 'connected' : 'offline'}</span>
            </p>
            <dl className="mt-5 grid grid-cols-2 gap-4">
              <div>
                <dt className="text-sm text-muted">Network delay</dt>
                <dd className="text-4xl font-extrabold tabular-nums text-accent">{delayWords(d.simDelayMs)}</dd>
              </div>
              <div>
                <dt className="text-sm text-muted">Clock offset</dt>
                <dd className="text-4xl font-extrabold tabular-nums">{d.clockOffsetMs} ms</dd>
              </div>
            </dl>
          </div>
        ))}
      </div>
    </>
  );
}

function Moment(props: { prompt: PromptDetail; now: number; devices: Device[]; clips: Clip[] }) {
  const { prompt, now } = props;
  const { showAt, createdAt } = prompt;
  const before = now < showAt;
  const left = Math.ceil((showAt - now) / 1000);

  // Lanes run from Fire to past zero, so opening the app and filming still fit.
  const start = createdAt;
  const end = showAt + Math.max(8000, (showAt - createdAt) * 0.5);
  const at = (t: number) => Math.min(100, Math.max(0, ((t - start) / (end - start)) * 100));

  const byId = new Map(props.devices.map((d) => [d.id, d]));
  const lanes = prompt.deliveries
    .map((delivery) => ({ delivery, device: byId.get(delivery.deviceId) }))
    .sort((a, b) => (a.device?.simDelayMs ?? 0) - (b.device?.simDelayMs ?? 0));
  const onTime = prompt.deliveries.filter((d) => d.receivedAt !== null && d.receivedAt <= showAt).length;
  const total = prompt.deliveries.length;
  const opened = prompt.deliveries.filter((d) => d.openedAt !== null).length;

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-6">
        <div>
          <p className={overline}>
            {prompt.kind === 'key' ? 'Key moment' : 'Random moment'} · {prompt.label} · zero at {clock(showAt)}
          </p>
          {before ? (
            <p aria-live="polite" className="mt-2 flex items-baseline gap-5">
              <span
                // A new element each second, so the tick plays once per number.
                key={left}
                className="text-[clamp(7rem,26vh,16rem)] leading-none font-extrabold tabular-nums text-accent motion-safe:animate-[tick_450ms_ease-out]"
              >
                {left}
              </span>
              <span className="text-2xl text-muted lg:text-3xl">{left === 1 ? 'second' : 'seconds'} to zero</span>
            </p>
          ) : (
            <div aria-live="polite" className="mt-3">
              <p className={`text-6xl font-extrabold tracking-tight lg:text-8xl ${onTime === total ? '' : 'text-gold'}`}>
                {onTime} of {total} on time
              </p>
              <p className="mt-4 max-w-4xl text-lg text-muted lg:text-2xl">
                {onTime === total
                  ? 'Every phone had the command before zero, so every phone hit zero together.'
                  : `${total - onTime} got the command after zero.`}
              </p>
            </div>
          )}
        </div>
        <dl className="flex gap-8 text-right">
          {([['Ready', onTime], ['Opened', opened], ['Clips', props.clips.length]] as const).map(([name, value]) => (
            <div key={name}>
              <dd className="text-5xl font-extrabold tabular-nums">{value}</dd>
              <dt className="text-sm font-bold uppercase tracking-widest text-muted">{name}</dt>
            </div>
          ))}
        </dl>
      </div>

      <section aria-label="Phones" className="flex flex-col gap-5 lg:gap-7">
        <div className="hidden items-center gap-6 text-sm font-bold uppercase tracking-widest text-muted md:flex">
          <span className="w-48 shrink-0 lg:w-60">Phone</span>
          <div className="relative flex-1">
            <span>Fire · {clock(createdAt)}</span>
            <span className="absolute -translate-x-1/2 text-ink" style={{ left: `${at(showAt)}%` }}>Zero</span>
          </div>
          <span className="w-48 shrink-0 text-right lg:w-64">Status</span>
        </div>
        {lanes.map(({ delivery, device }) => (
          <Lane
            key={delivery.deviceId}
            delivery={delivery}
            device={device}
            clip={props.clips.find((c) => c.deviceId === delivery.deviceId)}
            showAt={showAt}
            now={now}
            at={at}
          />
        ))}
        <Legend />
      </section>
    </>
  );
}

function Lane(props: {
  delivery: Delivery;
  device: Device | undefined;
  clip: Clip | undefined;
  showAt: number;
  now: number;
  at: (t: number) => number;
}) {
  const { delivery: d, showAt, now, at } = props;
  // Every lane starts at Fire, the left edge; the server holds the command back until sentAt.
  const held = at(d.sentAt ?? now);
  const counting = d.receivedAt !== null ? [d.receivedAt, Math.min(now, showAt)] as const : null;
  const late = d.receivedAt !== null && d.receivedAt > showAt;

  let status: { text: string; colour: string };
  if (d.receivedAt === null) {
    status = now < showAt
      ? { text: d.sentAt === null ? 'delayed' : 'on its way', colour: 'text-muted' }
      : { text: 'missed', colour: 'text-gold' };
  } else if (late) {
    status = { text: `late by ${((d.receivedAt - showAt) / 1000).toFixed(1)} s`, colour: 'text-gold' };
  } else if (now < showAt) {
    status = { text: `ready · ${((showAt - d.receivedAt) / 1000).toFixed(1)} s early`, colour: 'text-accent' };
  } else if (props.clip) {
    status = { text: CLIP_WORDS[props.clip.status], colour: 'text-clip' };
  } else if (d.openedAt !== null) {
    status = { text: 'opened · filming', colour: 'text-ink' };
  } else {
    status = { text: 'zero · on time', colour: 'text-live' };
  }

  return (
    <div className="flex flex-col gap-2 md:flex-row md:items-center md:gap-6">
      <div className="w-48 shrink-0 lg:w-60">
        <p className="truncate text-xl font-bold lg:text-2xl">{props.device?.name ?? 'Phone'}</p>
        <p className="text-sm text-muted lg:text-base">
          {props.device?.platform ?? '—'} · delay {delayWords(props.device?.simDelayMs ?? 0)} · {d.channel}
        </p>
      </div>
      {/* flex-1 only in the row layout: in a column it would squash the lane to no height. */}
      <div className="relative h-12 w-full shrink-0 overflow-hidden rounded-full bg-surface-2 md:w-auto md:flex-1 lg:h-16">
        {/* Held back by the simulated network delay. */}
        <div
          className="absolute inset-y-0 bg-[repeating-linear-gradient(135deg,rgb(255_255_255/0.14)_0_6px,transparent_6px_14px)]"
          style={{ left: 0, width: `${held}%` }}
        />
        {/* The phone's own countdown, from the moment it got the command. */}
        {counting && (
          <div
            className="absolute inset-y-0 bg-accent"
            style={{ left: `${at(counting[0])}%`, width: `${Math.max(0, at(counting[1]) - at(counting[0]))}%` }}
          />
        )}
        {d.openedAt !== null && <Mark at={at(d.openedAt)} className="bg-ink" label="Opened" />}
        {props.clip && <Mark at={at(props.clip.recordedAt)} className="bg-clip" label="Clip filmed" />}
        {/* Zero and, until then, now. */}
        <div className="absolute inset-y-0 w-0.5 bg-ink" style={{ left: `${at(showAt)}%` }} />
        {now < showAt && <div className="absolute inset-y-0 w-px bg-ink/40" style={{ left: `${at(now)}%` }} />}
      </div>
      <p className={`w-48 shrink-0 text-lg font-bold tabular-nums md:text-right lg:w-64 lg:text-xl ${status.colour}`}>
        {status.text}
      </p>
    </div>
  );
}

const CLIP_WORDS: Record<Clip['status'], string> = {
  uploaded: 'clip in',
  kept: 'clip kept',
  rejected: 'clip rejected',
  review: 'clip to review',
};

function Mark({ at, className, label }: { at: number; className: string; label: string }) {
  return (
    <span
      role="img"
      aria-label={label}
      title={label}
      className={`absolute top-1/2 size-4 -translate-1/2 rounded-full ring-2 ring-base lg:size-5 ${className}`}
      // Kept off the rounded ends, so a late mark is still whole.
      style={{ left: `${Math.min(97, Math.max(3, at))}%` }}
    />
  );
}

function Legend() {
  return (
    <p className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-muted md:pl-54 lg:pl-66">
      <span className="flex items-center gap-2">
        <span className="h-3 w-6 rounded-full bg-[repeating-linear-gradient(135deg,rgb(255_255_255/0.3)_0_3px,transparent_3px_7px)]" />
        Network delay
      </span>
      <span className="flex items-center gap-2"><span className="h-3 w-6 rounded-full bg-accent" />Counting down on the phone</span>
      <span className="flex items-center gap-2"><span className="size-3 rounded-full bg-ink" />Opened</span>
      <span className="flex items-center gap-2"><span className="size-3 rounded-full bg-clip" />Clip filmed</span>
    </p>
  );
}
