import {
  LEAD_SECONDS, LEAD_SECONDS_MAX, LEAD_SECONDS_MIN,
  type Delivery, type Device, type PromptCreateRequest, type PromptDetail, type PromptKind,
  type TimeResponse,
} from '@pulse/shared';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { panelSocket, request } from './api';

const KEY_STORE = 'pulse-key';
const field = 'rounded border border-neutral-700 bg-neutral-900 px-3 py-2';

export function Operator() {
  const [key, setKey] = useState(() => localStorage.getItem(KEY_STORE) ?? '');
  const [devices, setDevices] = useState<Device[]>([]);
  const [live, setLive] = useState(false);
  const [error, setError] = useState('');
  const [prompt, setPrompt] = useState<PromptDetail | null>(null);
  /** Server clock minus this browser's clock. */
  const [offset, setOffset] = useState(0);

  const load = useCallback(() => {
    request<Device[]>(key, '/devices')
      .then((list) => {
        setDevices(list);
        setError('');
      })
      .catch((e: Error) => setError(e.message));
    request<PromptDetail[]>(key, '/prompts')
      .then(([newest]) => setPrompt(newest ?? null))
      .catch(() => {});
    request<TimeResponse>(key, '/time')
      .then(({ now }) => setOffset(now - Date.now()))
      .catch(() => {});
  }, [key]);

  useEffect(() => {
    if (!key) return;
    localStorage.setItem(KEY_STORE, key);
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
        } else if (event.type === 'prompt') {
          load();
        } else if (event.type === 'delivery') {
          setPrompt((current) => (current ? withDelivery(current, event.delivery) : current));
        }
      },
    );
  }, [key, load]);

  return (
    <main className="mx-auto min-h-screen max-w-4xl space-y-8 p-6 text-neutral-100">
      <header className="flex flex-wrap items-center gap-4">
        <h1 className="text-2xl font-bold">Festival Pulse — Operator</h1>
        <span className={live ? 'text-green-400' : 'text-neutral-500'}>
          {live ? 'live' : 'not connected'}
        </span>
        <input
          className={`${field} ml-auto`}
          type="password"
          placeholder="Access key"
          aria-label="Access key"
          value={key}
          onChange={(e) => setKey(e.target.value.trim())}
        />
      </header>
      {error && <p role="alert" className="text-red-400">{error}</p>}
      <Fire accessKey={key} />
      {prompt && <LivePrompt prompt={prompt} devices={devices} offset={offset} />}
      <Phones accessKey={key} devices={devices} onError={setError} />
    </main>
  );
}

function Fire({ accessKey }: { accessKey: string }) {
  const [kind, setKind] = useState<PromptKind>('key');
  const [label, setLabel] = useState('Main Stage');
  const [lead, setLead] = useState(LEAD_SECONDS);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState('');

  async function fire(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const body: PromptCreateRequest = { kind, label, leadSeconds: lead };
      const prompt = await request<PromptDetail>(accessKey, '/prompts', body);
      setResult(`Fired at ${prompt.deliveries.length} enrolled phones.`);
    } catch (err) {
      setResult((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={fire} className="flex flex-wrap items-end gap-3">
      <label className="flex flex-col text-sm">
        Kind
        <select className={field} value={kind} onChange={(e) => setKind(e.target.value as PromptKind)}>
          <option value="key">Key moment</option>
          <option value="random">Random moment</option>
        </select>
      </label>
      <label className="flex flex-col text-sm">
        Label
        <input className={field} required maxLength={100} value={label} onChange={(e) => setLabel(e.target.value)} />
      </label>
      <label className="flex flex-col text-sm">
        Lead (s)
        <input
          className={`${field} w-24`}
          type="number"
          required
          min={LEAD_SECONDS_MIN}
          max={LEAD_SECONDS_MAX}
          value={lead}
          onChange={(e) => setLead(Number(e.target.value))}
        />
      </label>
      <button
        className="rounded bg-fuchsia-600 px-8 py-3 text-lg font-bold disabled:opacity-50"
        disabled={busy || !accessKey}
      >
        Fire
      </button>
      <p role="status" className="w-full text-sm text-neutral-300">{result}</p>
    </form>
  );
}

function withDelivery(prompt: PromptDetail, delivery: Delivery): PromptDetail {
  if (delivery.promptId !== prompt.promptId) return prompt;
  const deliveries = prompt.deliveries.map((d) => (d.deviceId === delivery.deviceId ? delivery : d));
  return { ...prompt, deliveries };
}

/** Seconds before zero, or after it when negative. */
function lead(showAt: number, at: number | null): string {
  if (at === null) return '—';
  const s = (showAt - at) / 1000;
  return s >= 0 ? `${s.toFixed(1)} s before` : `${(-s).toFixed(1)} s after`;
}

function LivePrompt({ prompt, devices, offset }: { prompt: PromptDetail; devices: Device[]; offset: number }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 100);
    return () => clearInterval(timer);
  }, []);
  const left = Math.ceil((prompt.showAt - now - offset) / 1000);
  const sent = prompt.deliveries.filter((d) => d.sentAt !== null).length;
  const inTime = prompt.deliveries.filter((d) => d.receivedAt !== null && d.receivedAt <= prompt.showAt).length;

  return (
    <section className="overflow-x-auto">
      <h2 className="text-lg font-semibold">
        {prompt.label} · {left > 0 ? <span className="tabular-nums">{left} s</span> : 'filming'}
      </h2>
      <p className="mb-2 text-sm text-neutral-400">
        Sent {sent} of {prompt.deliveries.length} · received before zero {inTime}
      </p>
      <table className="w-full text-left text-sm">
        <thead className="text-neutral-400">
          <tr>
            {['Phone', 'Channel', 'Sent', 'Received', 'Opened', 'Push'].map((h) => (
              <th key={h} className="py-1 pr-4 font-medium">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody className="tabular-nums">
          {prompt.deliveries.map((d) => (
            <tr key={d.deviceId} className="border-t border-neutral-800">
              <td className="py-2 pr-4">{devices.find((x) => x.id === d.deviceId)?.name ?? d.deviceId}</td>
              <td className="pr-4">{d.channel}</td>
              <td className="pr-4">{lead(prompt.showAt, d.sentAt)}</td>
              <td className="pr-4">{lead(prompt.showAt, d.receivedAt)}</td>
              <td className="pr-4">{lead(prompt.showAt, d.openedAt)}</td>
              <td className="pr-4">{d.pushResult ?? '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function Delay({ accessKey, device, onError }: { accessKey: string; device: Device; onError: (m: string) => void }) {
  function save(value: string) {
    const simDelayMs = Math.round(Math.min(10, Math.max(0, Number(value) || 0)) * 1000);
    if (simDelayMs === device.simDelayMs) return;
    request(accessKey, `/devices/${encodeURIComponent(device.id)}`, { simDelayMs }, 'PATCH')
      .catch((e: Error) => onError(e.message));
  }
  return (
    <input
      // Remount when the server's value changes, so the field shows it.
      key={device.simDelayMs}
      className={`${field} w-20 py-1`}
      type="number"
      min={0}
      max={10}
      step={1}
      aria-label={`Delay in seconds for ${device.name}`}
      defaultValue={device.simDelayMs / 1000}
      onBlur={(e) => save(e.target.value)}
      onKeyDown={(e) => e.key === 'Enter' && save(e.currentTarget.value)}
    />
  );
}

function Phones({ accessKey, devices, onError }: { accessKey: string; devices: Device[]; onError: (m: string) => void }) {
  return (
    <section className="overflow-x-auto">
      <h2 className="mb-2 text-lg font-semibold">Phones ({devices.length})</h2>
      <table className="w-full text-left text-sm">
        <thead className="text-neutral-400">
          <tr>
            {['Name', 'Platform', 'Role', 'Enrolled', 'Connected', 'Last seen', 'Clock offset', 'Delay (s)'].map((h) => (
              <th key={h} className="py-1 pr-4 font-medium">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {devices.map((d) => (
            <tr key={d.id} className="border-t border-neutral-800">
              <td className="py-2 pr-4">{d.name}</td>
              <td className="pr-4">{d.platform}</td>
              <td className="pr-4">{d.role}</td>
              <td className="pr-4">{d.joined ? 'yes' : 'no'}</td>
              <td className={`pr-4 ${d.connected ? 'text-green-400' : 'text-neutral-500'}`}>
                {d.connected ? 'yes' : 'no'}
              </td>
              <td className="pr-4">{d.lastSeenAt ? new Date(d.lastSeenAt).toLocaleTimeString() : '—'}</td>
              <td className="pr-4">{d.clockOffsetMs} ms</td>
              <td><Delay accessKey={accessKey} device={d} onError={onError} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
