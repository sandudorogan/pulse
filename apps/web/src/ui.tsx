// The window frame every page shares: title, server clock, live mark, access key.
import type { TimeResponse } from '@pulse/shared';
import { useEffect, useState, type ReactNode } from 'react';
import { request } from './api';
import wordmark from './assets/nibiru-logo.svg';

const KEY_STORE = 'pulse-key';

export const control = 'rounded-full border border-line bg-panel px-4 py-2';
export const card = 'rounded-2xl border border-line bg-panel';
export const heading = 'mb-3 text-sm font-bold uppercase tracking-widest text-muted';

export function useAccessKey() {
  const [key, setKey] = useState(() => localStorage.getItem(KEY_STORE) ?? '');
  useEffect(() => {
    localStorage.setItem(KEY_STORE, key);
  }, [key]);
  // A server with the key check off answers without one. Any non-empty key then starts the page.
  useEffect(() => {
    if (key) return;
    fetch('/api/time')
      .then((r) => r.ok && setKey((typed) => typed || 'open'))
      .catch(() => {});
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
  /** Left out on a page that never calls the server. */
  accessKey?: string;
  onKey?: (key: string) => void;
  now: number;
  live?: boolean;
  error?: string;
  children: ReactNode;
}) {
  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-10 flex min-h-16 flex-wrap items-center gap-4 border-b border-line bg-base/72 px-5 py-2 backdrop-blur-xl backdrop-saturate-[1.8] lg:px-12">
        <img src={wordmark} alt="NIBIRU" className="h-6" />
        <h1 className="text-sm font-bold uppercase tracking-wider">
          <span className="text-accent">Pulse</span> · {props.title}
        </h1>
        <div className="ml-auto" />
        {props.accessKey !== undefined && (
          <input
            className={`${control} w-40 text-sm`}
            type="password"
            placeholder="Access key"
            aria-label="Access key"
            value={props.accessKey}
            onChange={(e) => props.onKey?.(e.target.value.trim())}
          />
        )}
        <span className="tabular-nums text-muted">{clock(props.now)}</span>
        {props.live !== undefined && (
          <span className={props.live ? 'font-bold text-live' : 'text-muted'}>
            ● {props.live ? 'Live' : 'Offline'}
          </span>
        )}
      </header>
      {props.error && (
        <p role="alert" className="border-b border-line px-5 py-2 text-danger lg:px-12">{props.error}</p>
      )}
      {props.children}
    </div>
  );
}
