// The window frame every page shares: sign-in, title, server clock, live mark.
import type { TimeResponse } from '@pulse/shared';
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { request } from './api';
import wordmark from './assets/nibiru-logo.svg';

const KEY_STORE = 'pulse-key';

export const control = 'rounded-full border border-line bg-panel px-4 py-2';
export const card = 'rounded-2xl border border-line bg-panel';
export const heading = 'mb-3 text-sm font-bold uppercase tracking-widest text-muted';

/** The access key the person signed in with. Pages render only behind AccessGate, so it is set. */
export function useAccessKey(): string {
  return useState(() => localStorage.getItem(KEY_STORE) ?? '')[0];
}

/** <video> and <img> cannot send headers, so the server also reads the key from this cookie. */
function keyCookie(key: string) {
  document.cookie = key
    ? `pulse_key=${encodeURIComponent(key)}; Path=/; SameSite=Strict`
    : 'pulse_key=; Path=/; Max-Age=0; SameSite=Strict';
}

export function signOut() {
  localStorage.removeItem(KEY_STORE);
  keyCookie('');
  location.reload();
}

/** Why a key was not let in, in words that say what to do next. */
function refusal(e: Error): string {
  if (e.message === 'Wrong access key') return 'That access key is not right. Check it and try again.';
  if (e instanceof TypeError) return 'The server cannot be reached. Check the connection and try again.';
  return `${e.message}. Try again in a moment.`;
}

/** Shows the sign-in card until the server accepts an access key, then the page. */
export function AccessGate({ children }: { children: ReactNode }) {
  const [state, setState] = useState<'checking' | 'out' | 'in'>(() => (localStorage.getItem(KEY_STORE) ? 'checking' : 'out'));
  const [error, setError] = useState('');

  async function enter(key: string) {
    await request<TimeResponse>(key, '/time');
    localStorage.setItem(KEY_STORE, key);
    keyCookie(key);
    setError('');
    setState('in');
  }

  // A key kept from an earlier visit is checked once; if the server no longer takes it, sign in again.
  useEffect(() => {
    if (state !== 'checking') return;
    enter(localStorage.getItem(KEY_STORE) ?? '').catch((e: Error) => {
      if (e.message === 'Wrong access key') localStorage.removeItem(KEY_STORE);
      setError(refusal(e));
      setState('out');
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (state === 'in') return children;
  if (state === 'checking') return null;
  return <SignIn error={error} onEnter={(key) => enter(key).catch((e: Error) => setError(refusal(e)))} />;
}

function SignIn({ error, onEnter }: { error: string; onEnter: (key: string) => Promise<void> }) {
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!key.trim() || busy) return;
    setBusy(true);
    await onEnter(key.trim());
    setBusy(false);
  }

  return (
    <main className="grid min-h-screen place-items-center px-5">
      <form onSubmit={(e) => void submit(e)} className="w-full max-w-sm space-y-6 rounded-3xl border border-accent bg-panel p-8">
        <div className="flex items-center gap-3">
          <img src={wordmark} alt="NIBIRU" className="h-6" />
          <span className="text-sm font-bold uppercase tracking-wider text-accent">Pulse</span>
        </div>
        <div>
          <h1 className="text-2xl font-bold">Sign in</h1>
          <p className="mt-1 text-sm text-muted">Enter the access key to open the panel.</p>
        </div>
        <label className="block space-y-2">
          <span className="text-sm font-bold">Access key</span>
          <input
            className="block h-11 w-full rounded-xl border border-line bg-base px-4 focus:border-accent focus:outline-none"
            type="password"
            autoComplete="current-password"
            autoFocus
            value={key}
            onChange={(e) => setKey(e.target.value)}
          />
        </label>
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
        <button
          type="submit"
          disabled={!key.trim() || busy}
          className="h-11 w-full rounded-full bg-accent font-bold text-base disabled:opacity-50"
        >
          {busy ? 'Checking…' : 'Enter →'}
        </button>
      </form>
    </main>
  );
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

/** The pages, in the header of each. */
const PAGES = [
  { path: '/operator', label: 'Master panel' },
  { path: '/editor', label: 'Editor' },
  { path: '/analytics', label: 'Analytics' },
  { path: '/sim', label: 'Batch plan' },
];

export function Shell(props: {
  title: string;
  /** False on the projector view, which shows no sign-out. */
  signOut?: boolean;
  now: number;
  live?: boolean;
  error?: string;
  /** Extra controls at the right of the header, such as a help button. */
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="flex min-h-screen flex-col">
      <header className="top-0 z-10 flex min-h-16 flex-wrap items-center gap-x-4 gap-y-2 md:sticky border-b border-line bg-base/72 px-5 py-2 backdrop-blur-xl backdrop-saturate-[1.8] lg:px-12">
        <a href="/operator" className="flex items-center gap-3" aria-label="Pulse home">
          <img src={wordmark} alt="NIBIRU" className="h-6" />
          <span className="text-sm font-bold uppercase tracking-wider text-accent">Pulse</span>
        </a>
        <h1 className="sr-only">{props.title}</h1>
        {/* On a phone the tabs take their own row and scroll sideways. */}
        <nav aria-label="Pages" className="order-last flex w-full gap-1 overflow-x-auto whitespace-nowrap text-sm font-bold uppercase tracking-wider md:order-none md:w-auto">
          {PAGES.map((page) => {
            const here = location.pathname.startsWith(page.path) || (page.path === '/operator' && location.pathname === '/');
            return (
              <a
                key={page.path}
                href={page.path}
                aria-current={here ? 'page' : undefined}
                className={`rounded-full px-3 py-1.5 ${here ? 'bg-surface-2 text-ink' : 'text-muted hover:text-ink'}`}
              >
                {page.label}
              </a>
            );
          })}
        </nav>
        <div className="ml-auto" />
        {props.actions}
        {props.signOut !== false && (
          <button type="button" className={`${control} text-sm text-muted hover:text-ink`} onClick={signOut}>
            Sign out
          </button>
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
