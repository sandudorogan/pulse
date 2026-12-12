import {
  LEAD_SECONDS, LEAD_SECONDS_MAX, LEAD_SECONDS_MIN,
  type Device, type PromptCreateRequest, type PromptDetail, type PromptKind,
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

  const load = useCallback(() => {
    request<Device[]>(key, '/devices')
      .then((list) => {
        setDevices(list);
        setError('');
      })
      .catch((e: Error) => setError(e.message));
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
        if (event.type !== 'device') return;
        setDevices((list) =>
          list.some((d) => d.id === event.device.id)
            ? list.map((d) => (d.id === event.device.id ? event.device : d))
            : [...list, event.device],
        );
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
      <Phones devices={devices} />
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
      setResult(
        `Sent to ${prompt.counts.sent} of ${prompt.deliveries.length} enrolled phones. ` +
          `Zero at ${new Date(prompt.showAt).toLocaleTimeString()}.`,
      );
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

function Phones({ devices }: { devices: Device[] }) {
  return (
    <section>
      <h2 className="mb-2 text-lg font-semibold">Phones ({devices.length})</h2>
      <table className="w-full text-left text-sm">
        <thead className="text-neutral-400">
          <tr>
            {['Name', 'Platform', 'Role', 'Enrolled', 'Connected', 'Last seen', 'Clock offset'].map((h) => (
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
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
