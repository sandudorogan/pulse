// The master panel (mockup 7): stages on the left, prompts and delivery on the right.
import {
  EXPIRY_SECONDS, LEAD_SECONDS,
  type Clip, type ClipStatus, type Device, type PromptCreateRequest, type PromptDetail, type PromptKind,
} from '@pulse/shared';
import { useState, type ReactNode } from 'react';
import { request } from './api';
import { beforeZero, usePanel } from './panel';
import { card, clock, control, heading, Shell, useAccessKey, useServerNow } from './ui';

const LEADS = [5, LEAD_SECONDS, 30, 60];

/** Opens this trigger's clips in the editor, in one editor tab that later clicks reuse. */
function EditorLink({ prompt, className = '' }: { prompt: PromptDetail; className?: string }) {
  return (
    <a
      className={`${control} inline-block text-xs font-bold normal-case tracking-normal hover:border-accent ${className}`}
      href={editorFor(prompt.promptId)}
      target="pulse-editor"
      title={`Open the clips of ${prompt.label} at ${clock(prompt.showAt)} in the editor`}
    >
      Open in editor →
    </a>
  );
}
const EXPIRIES = [300, EXPIRY_SECONDS, 900, 1800];

export function Operator() {
  const key = useAccessKey();
  const now = useServerNow(key);
  const { devices, prompts, clips, stages, live, error, setError, fail, loadPrompts } = usePanel(key);
  const [skipped, setSkipped] = useState<Set<string>>(new Set());

  const phones = devices.filter((d) => d.role === 'attendee');
  const enrolled = phones.filter((d) => d.joined);
  const targets = enrolled.filter((d) => !skipped.has(d.id));
  const last = prompts[0];
  const lastClips = last ? clips.filter((c) => c.promptId === last.promptId) : [];
  const unprompted = clips.filter((c) => c.promptId === '').length;

  return (
    <Shell
      title="Master panel"
      now={now}
      live={live}
      error={error}
      actions={
        <a
          className={`${control} text-sm font-bold`}
          href="/demo"
          target="pulse-demo"
          title="Opens the view for the projector in its own window"
        >
          Demo view
        </a>
      }
    >
      <div className="flex flex-1 flex-col md:flex-row">
        <Controls
          accessKey={key}
          stages={stages}
          targets={targets.map((d) => d.id)}
          everyone={targets.length === enrolled.length}
          onFired={() => { setError(''); loadPrompts(); }}
          onError={fail}
        />
        <main className="min-w-0 flex-1 space-y-7 p-6">
          {last ? (
            <LastPrompt prompt={last} now={now} enrolled={enrolled} />
          ) : (
            <p className="text-muted">Nothing fired yet.</p>
          )}
          <Phones
            accessKey={key}
            phones={phones}
            prompt={last}
            clips={lastClips}
            skipped={skipped}
            onSkip={setSkipped}
            onError={fail}
          />
          {prompts.length > 0 && <History prompts={prompts} />}
          {unprompted > 0 && (
            <p className={`${card} flex items-center justify-between gap-3 p-4`}>
              <span className="text-muted">
                <b className="tabular-nums text-ink">{unprompted}</b> {unprompted === 1 ? 'clip' : 'clips'} filmed
                without a prompt (Record now)
              </span>
              <a className={`${control} text-sm font-bold`} href="/editor">Open editor</a>
            </p>
          )}
          <p className={`${card} flex items-center justify-between gap-3 p-4`}>
            <span className="text-muted">Batch plan for 30,000 people</span>
            <a className={`${control} text-sm font-bold`} href="/sim">View</a>
          </p>
        </main>
      </div>
    </Shell>
  );
}

function Controls(props: {
  accessKey: string;
  stages: string[];
  targets: string[];
  everyone: boolean;
  onFired: () => void;
  onError: (e: Error) => void;
}) {
  const [leadSeconds, setLead] = useState(LEAD_SECONDS);
  const [expirySeconds, setExpiry] = useState(EXPIRY_SECONDS);
  const [busy, setBusy] = useState(false);
  const disabled = busy || !props.accessKey || props.targets.length === 0;

  async function fire(kind: PromptKind, label: string) {
    setBusy(true);
    const body: PromptCreateRequest = {
      kind, label, leadSeconds, expirySeconds,
      ...(props.everyone ? {} : { deviceIds: props.targets }),
    };
    try {
      await request<PromptDetail>(props.accessKey, '/prompts', body);
      props.onFired();
    } catch (e) {
      props.onError(e as Error);
    } finally {
      setBusy(false);
    }
  }

  return (
    <aside className="w-full shrink-0 space-y-3 border-line p-5 md:w-80 md:border-r">
      <h2 className={heading}>Stages</h2>
      {props.stages.map((stage) => (
        <div key={stage} className={`${card} space-y-3 p-4`}>
          <h3 className="text-lg font-bold uppercase tracking-tight">{stage}</h3>
          <button
            type="button"
            className="h-11 w-full rounded-full bg-accent text-sm font-bold text-base disabled:opacity-50"
            disabled={disabled}
            onClick={() => fire('key', stage)}
          >
            Fire key moment
          </button>
        </div>
      ))}
      <button
        type="button"
        className="h-11 w-full rounded-full border border-ink/60 text-sm font-bold disabled:opacity-50"
        disabled={disabled}
        onClick={() => fire('random', 'All areas')}
      >
        Fire random moment
      </button>
      <label className={`${control} flex items-center justify-between`}>
        Lead time
        <select className="bg-panel text-right text-muted" value={leadSeconds} onChange={(e) => setLead(Number(e.target.value))}>
          {LEADS.map((s) => <option key={s} value={s}>{s} s</option>)}
        </select>
      </label>
      <label className={`${control} flex items-center justify-between`}>
        Expires
        <select className="bg-panel text-right text-muted" value={expirySeconds} onChange={(e) => setExpiry(Number(e.target.value))}>
          {EXPIRIES.map((s) => <option key={s} value={s}>{s / 60} min</option>)}
        </select>
      </label>
      <p className="text-sm text-muted">
        Fires at {props.targets.length} enrolled {props.targets.length === 1 ? 'phone' : 'phones'}.
      </p>
    </aside>
  );
}

const Kind = ({ kind }: { kind: PromptKind }) => (
  <span
    className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider ${
      kind === 'key' ? 'border-accent bg-accent text-base' : 'border-ink/60 text-ink'
    }`}
  >
    {kind === 'key' ? 'Key' : 'Random'}
  </span>
);

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex justify-between gap-4 border-b border-line py-2.5 last:border-b-0">
      <dt className="text-muted">{label}</dt>
      <dd className="text-right font-semibold tabular-nums">{children}</dd>
    </div>
  );
}

/** The editor, showing only the clips filmed for this trigger. */
const editorFor = (promptId: string) => `/editor?trigger=${encodeURIComponent(promptId)}`;

function LastPrompt({ prompt, now, enrolled }: { prompt: PromptDetail; now: number; enrolled: Device[] }) {
  const { counts, showAt } = prompt;
  const opened = prompt.deliveries.filter((d) => d.openedAt !== null).length;
  const ahead = prompt.deliveries
    .filter((d) => d.receivedAt !== null && d.receivedAt <= showAt)
    .map((d) => (showAt - d.receivedAt!) / 1000)
    .sort((a, b) => a - b);
  const left = Math.ceil((showAt - now) / 1000);
  const missed = prompt.deliveries.length - counts.receivedBeforeShowAt;
  const percent = counts.sent ? ` (${Math.round((counts.receivedBeforeShowAt / counts.sent) * 1000) / 10}%)` : '';

  return (
    <section>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h2 className={heading.replace('mb-3 ', '')}>
          Last prompt · {clock(showAt)} · {prompt.label}
          {left > 0 && <span className="ml-3 text-accent">zero in {left} s</span>}
        </h2>
        <EditorLink prompt={prompt} className="py-1.5" />
      </div>
      <div className="grid grid-cols-3 gap-3">
        {([['Notified', counts.sent], ['Opened', opened], ['Uploaded', counts.clips]] as const).map(([name, value]) => (
          <div key={name} className={`${card} p-4`}>
            <p className="text-3xl font-extrabold tabular-nums">{value.toLocaleString('en-US')}</p>
            <p className="text-sm text-muted">{name}</p>
          </div>
        ))}
      </div>
      <h2 className={`${heading} mt-5`}>Delivery</h2>
      <dl className={`${card} px-4 py-1`}>
        <Row label="Opted in">
          {enrolled.length} · {enrolled.filter((d) => d.connected).length} connected
        </Row>
        <Row label="Command received">{counts.receivedBeforeShowAt} before zero{percent}</Row>
        <Row label="Ahead of zero">
          {ahead.length
            ? `median ${ahead[Math.floor(ahead.length / 2)]!.toFixed(1)} s · slowest ${ahead[0]!.toFixed(1)} s`
            : '—'}
        </Row>
        <Row label="Late or missed">
          <span className={left <= 0 && missed > 0 ? 'text-warn' : ''}>{left > 0 ? 'waiting' : missed}</span>
        </Row>
        <Row label="Clips">
          {counts.clips} in · {counts.kept} kept · {counts.rejected} rejected
          {counts.clips - counts.kept - counts.rejected > 0 && ` · ${counts.clips - counts.kept - counts.rejected} to review`}
          {counts.late > 0 && <span className="text-warn"> · {counts.late} late</span>}
        </Row>
      </dl>
    </section>
  );
}

function Delay({ accessKey, device, onError }: { accessKey: string; device: Device; onError: (e: Error) => void }) {
  function save(value: string) {
    const simDelayMs = Math.round(Math.min(10, Math.max(0, Number(value) || 0)) * 1000);
    if (simDelayMs === device.simDelayMs) return;
    request(accessKey, `/devices/${encodeURIComponent(device.id)}`, { simDelayMs }, 'PATCH').catch(onError);
  }
  return (
    <input
      // Remount when the server's value changes, so the field shows it.
      key={device.simDelayMs}
      className="w-16 rounded-xl border border-line bg-base px-2 py-1"
      type="number"
      min={0}
      max={10}
      aria-label={`Delay in seconds for ${device.name}`}
      defaultValue={device.simDelayMs / 1000}
      onBlur={(e) => save(e.target.value)}
      onKeyDown={(e) => e.key === 'Enter' && save(e.currentTarget.value)}
    />
  );
}

const STATUS_WORD: Record<ClipStatus, string> = {
  uploaded: 'checking',
  kept: 'kept',
  rejected: 'rejected',
  review: 'review',
};
const STATUS_COLOUR: Record<ClipStatus, string> = {
  uploaded: 'text-muted',
  kept: 'text-live',
  rejected: 'text-danger',
  review: 'text-warn',
};

/** The phone's clip for the last prompt: its status in words, or why there is none yet. */
function ClipCell({ clip, opened }: { clip: Clip | undefined; opened: boolean }) {
  if (clip) {
    return (
      <span className={STATUS_COLOUR[clip.status]}>
        {STATUS_WORD[clip.status]}
        {clip.late && <span className="ml-1 text-warn">late</span>}
      </span>
    );
  }
  return <span className="text-muted">{opened ? 'waiting' : '—'}</span>;
}

function Phones(props: {
  accessKey: string;
  phones: Device[];
  prompt: PromptDetail | undefined;
  clips: Clip[];
  skipped: Set<string>;
  onSkip: (next: Set<string>) => void;
  onError: (e: Error) => void;
}) {
  const toggle = (id: string) => {
    const next = new Set(props.skipped);
    if (!next.delete(id)) next.add(id);
    props.onSkip(next);
  };
  const lead = (at: number | null | undefined) => (props.prompt ? beforeZero(props.prompt.showAt, at) : '—');

  return (
    <section className="overflow-x-auto">
      <h2 className={heading}>Phones · {props.phones.length}</h2>
      <table className="w-full whitespace-nowrap text-left text-sm">
        <thead className="text-muted">
          <tr>
            {['Target', 'Name', 'Platform', 'Connected', 'Clock offset', 'Delay (s)', 'Sent', 'Received', 'Opened', 'Channel', 'Clip'].map((h) => (
              <th key={h} className="py-1 pr-4 font-medium">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody className="tabular-nums">
          {props.phones.map((d) => {
            const row = props.prompt?.deliveries.find((x) => x.deviceId === d.id);
            return (
              <tr key={d.id} className="border-t border-line">
                <td className="py-2 pr-4">
                  <input
                    type="checkbox"
                    className="accent-accent"
                    aria-label={`Send to ${d.name}`}
                    disabled={!d.joined}
                    checked={d.joined && !props.skipped.has(d.id)}
                    onChange={() => toggle(d.id)}
                  />
                </td>
                <td className="pr-4">
                  {d.name}
                  {!d.joined && <span className="ml-2 text-muted">not enrolled</span>}
                </td>
                <td className="pr-4">{d.platform}</td>
                <td className={`pr-4 ${d.connected ? 'text-live' : 'text-muted'}`}>{d.connected ? 'yes' : 'no'}</td>
                <td className="pr-4">{d.clockOffsetMs} ms</td>
                <td className="pr-4"><Delay accessKey={props.accessKey} device={d} onError={props.onError} /></td>
                <td className="pr-4">{row ? (row.sentAt === null ? 'waiting' : lead(row.sentAt)) : '—'}</td>
                <td className="pr-4">{lead(row?.receivedAt)}</td>
                <td className="pr-4">{lead(row?.openedAt)}</td>
                <td className="pr-4">
                  {row ? row.channel : '—'}
                  {row?.pushResult && row.pushResult !== 'ok' && <span className="ml-2 text-warn">{row.pushResult}</span>}
                </td>
                <td className="pr-4">
                  {row ? (
                    <ClipCell
                      clip={props.clips.find((c) => c.deviceId === d.id)}
                      opened={row.openedAt !== null}
                    />
                  ) : '—'}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}

function History({ prompts }: { prompts: PromptDetail[] }) {
  return (
    <section className="overflow-x-auto">
      <h2 className={heading}>Prompts fired</h2>
      <table className="w-full whitespace-nowrap text-left text-sm">
        <thead className="text-muted">
          <tr>
            {['Zero', 'Kind', 'Label', 'Sent', 'In time', 'Clips', 'Kept', 'Rejected', 'Late clips', ''].map((h) => (
              <th key={h} className="py-1 pr-4 font-medium">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody className="tabular-nums">
          {prompts.slice(0, 8).map((p) => (
            <tr key={p.promptId} className="border-t border-line">
              <td className="py-2 pr-4">{clock(p.showAt)}</td>
              <td className="pr-4"><Kind kind={p.kind} /></td>
              <td className="pr-4">{p.label}</td>
              <td className="pr-4">{p.counts.sent}</td>
              <td className="pr-4">{p.counts.receivedBeforeShowAt} of {p.deliveries.length}</td>
              <td className="pr-4">{p.counts.clips}</td>
              <td className="pr-4">{p.counts.kept}</td>
              <td className="pr-4">{p.counts.rejected}</td>
              <td className={`pr-4 ${p.counts.late ? 'text-warn' : ''}`}>{p.counts.late}</td>
              <td className="py-1.5 text-right"><EditorLink prompt={p} className="py-1" /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
