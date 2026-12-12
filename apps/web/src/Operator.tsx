// The master panel (mockup 7): stages on the left, prompts and delivery on the right.
import {
  EXPIRY_SECONDS, LEAD_SECONDS,
  type Delivery, type Device, type PromptCreateRequest, type PromptDetail, type PromptKind,
  type ScheduleResponse,
} from '@pulse/shared';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { panelSocket, request } from './api';
import { card, clock, control, heading, Shell, useAccessKey, useServerNow } from './ui';

const DEFAULT_STAGES = ['Main Stage', 'Secondary Stage'];
const LEADS = [5, LEAD_SECONDS, 30, 60];
const EXPIRIES = [300, EXPIRY_SECONDS, 900, 1800];

export function Operator() {
  const [key, setKey] = useAccessKey();
  const now = useServerNow(key);
  const [devices, setDevices] = useState<Device[]>([]);
  const [prompts, setPrompts] = useState<PromptDetail[]>([]);
  const [stages, setStages] = useState(DEFAULT_STAGES);
  const [live, setLive] = useState(false);
  const [error, setError] = useState('');
  const [skipped, setSkipped] = useState<Set<string>>(new Set());

  const fail = useCallback((e: Error) => setError(e.message), []);

  const loadPrompts = useCallback(() => {
    request<PromptDetail[]>(key, '/prompts').then(setPrompts).catch(fail);
  }, [key, fail]);

  const load = useCallback(() => {
    request<Device[]>(key, '/devices')
      .then((list) => {
        setDevices(list);
        setError('');
      })
      .catch(fail);
    loadPrompts();
    // The schedule route may not exist yet; the default stages stand in.
    request<ScheduleResponse>(key, '/schedule')
      .then((slots) => {
        const names = [...new Set(slots.map((s) => s.stage))];
        setStages(names.length ? names : DEFAULT_STAGES);
      })
      .catch(() => {});
  }, [key, fail, loadPrompts]);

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
        if (event.type === 'device') {
          setDevices((list) =>
            list.some((d) => d.id === event.device.id)
              ? list.map((d) => (d.id === event.device.id ? event.device : d))
              : [...list, event.device],
          );
        } else if (event.type === 'delivery') {
          setPrompts((list) => list.map((p) => withDelivery(p, event.delivery)));
        } else if (event.type === 'schedule') {
          load();
        } else if (event.type === 'prompt' || event.type === 'clip') {
          loadPrompts();
        }
      },
    );
  }, [key, load, loadPrompts]);

  const phones = devices.filter((d) => d.role === 'attendee');
  const enrolled = phones.filter((d) => d.joined);
  const targets = enrolled.filter((d) => !skipped.has(d.id));
  const last = prompts[0];

  return (
    <Shell title="Master panel" accessKey={key} onKey={setKey} now={now} live={live} error={error}>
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
            skipped={skipped}
            onSkip={setSkipped}
            onError={fail}
          />
          {prompts.length > 0 && <History prompts={prompts} />}
          <p className={`${card} flex items-center justify-between gap-3 p-4`}>
            <span className="text-muted">Batch plan for 30,000 people</span>
            <a className={`${control} text-sm font-bold`} href="/sim">View</a>
          </p>
        </main>
      </div>
    </Shell>
  );
}

function withDelivery(prompt: PromptDetail, delivery: Delivery): PromptDetail {
  if (delivery.promptId !== prompt.promptId) return prompt;
  const deliveries = prompt.deliveries.map((d) => (d.deviceId === delivery.deviceId ? delivery : d));
  return {
    ...prompt,
    deliveries,
    counts: {
      ...prompt.counts,
      sent: deliveries.filter((d) => d.sentAt !== null).length,
      receivedBeforeShowAt: deliveries.filter((d) => d.receivedAt !== null && d.receivedAt <= prompt.showAt).length,
    },
  };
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
      <h2 className={heading}>
        Last prompt · {clock(showAt)} · {prompt.label}
        {left > 0 && <span className="ml-3 text-accent">zero in {left} s</span>}
      </h2>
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

function Phones(props: {
  accessKey: string;
  phones: Device[];
  prompt: PromptDetail | undefined;
  skipped: Set<string>;
  onSkip: (next: Set<string>) => void;
  onError: (e: Error) => void;
}) {
  const toggle = (id: string) => {
    const next = new Set(props.skipped);
    if (!next.delete(id)) next.add(id);
    props.onSkip(next);
  };
  const lead = (at: number | null | undefined) => {
    if (!props.prompt || at == null) return '—';
    const s = (props.prompt.showAt - at) / 1000;
    return s >= 0 ? `${s.toFixed(1)} s before` : `${(-s).toFixed(1)} s after`;
  };

  return (
    <section className="overflow-x-auto">
      <h2 className={heading}>Phones · {props.phones.length}</h2>
      <table className="w-full whitespace-nowrap text-left text-sm">
        <thead className="text-muted">
          <tr>
            {['Target', 'Name', 'Platform', 'Connected', 'Clock offset', 'Delay (s)', 'Received', 'Opened', 'Channel'].map((h) => (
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
                <td className="pr-4">{lead(row?.receivedAt)}</td>
                <td className="pr-4">{lead(row?.openedAt)}</td>
                <td className="pr-4">
                  {row ? row.channel : '—'}
                  {row?.pushResult && row.pushResult !== 'ok' && <span className="ml-2 text-warn">{row.pushResult}</span>}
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
      <table className="w-full text-left text-sm">
        <tbody className="tabular-nums">
          {prompts.slice(0, 8).map((p) => (
            <tr key={p.promptId} className="border-b border-line">
              <td className="py-2 pr-4">{clock(p.showAt)}</td>
              <td className="pr-4"><Kind kind={p.kind} /></td>
              <td className="pr-4">{p.label}</td>
              <td className="pr-4 text-muted">
                {p.counts.receivedBeforeShowAt} of {p.deliveries.length} in time · {p.counts.clips} clips
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
