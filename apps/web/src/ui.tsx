// The window frame every page shares: title, server clock, live mark, access key.
import type { TimeResponse } from '@pulse/shared';
import { useEffect, useState, type ReactNode } from 'react';
import { request } from './api';

const KEY_STORE = 'pulse-key';

export const control = 'rounded-lg border border-line bg-panel px-3 py-2';
export const heading = 'mb-3 text-xs font-semibold uppercase tracking-widest text-muted';

export function useAccessKey() {
  const [key, setKey] = useState(() => localStorage.getItem(KEY_STORE) ?? '');
  useEffect(() => {
    localStorage.setItem(KEY_STORE, key);
  }, [key]);
  return [key, setKey] as const;
}

/** Server time, ticking. Uses the browser clock until the server has answered. */
export function useServerNow(key: string): number {
  const [offset, setOffset] = useState(0);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!key) return;
    request<TimeResponse>(key, '/time')
      .then((t) => setOffset(t.now - Date.now()))
      .catch(() => {});
  }, [key]);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(timer);
  }, []);
  return now + offset;
}

export const clock = (ms: number) => new Date(ms).toLocaleTimeString('en-GB');

export function Shell(props: {
  title: string;
  accessKey: string;
  onKey: (key: string) => void;
  now: number;
  live: boolean;
  error: string;
  children: ReactNode;
}) {
  return (
    <div className="flex min-h-screen flex-col">
      <header className="flex flex-wrap items-center gap-4 border-b border-line bg-panel px-5 py-3">
        <h1 className="font-semibold">Festival Pulse · {props.title}</h1>
        <input
          className="ml-auto w-40 rounded-md border border-line bg-base px-2 py-1 text-sm"
          type="password"
          placeholder="Access key"
          aria-label="Access key"
          value={props.accessKey}
          onChange={(e) => props.onKey(e.target.value.trim())}
        />
        <span className="tabular-nums text-muted">{clock(props.now)}</span>
        <span className={props.live ? 'font-semibold text-live' : 'text-muted'}>
          ● {props.live ? 'Live' : 'Offline'}
        </span>
      </header>
      {props.error && (
        <p role="alert" className="border-b border-line px-5 py-2 text-accent">{props.error}</p>
      )}
      {props.children}
    </div>
  );
}
