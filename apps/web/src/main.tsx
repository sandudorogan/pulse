import { lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { Operator } from './Operator';
import { AccessGate } from './ui';
import './style.css';

// The editor carries the video player, so it loads only when asked for.
const Editor = lazy(() => import('./editor/Editor').then((m) => ({ default: m.Editor })));

const Sim = lazy(() => import('./sim/Sim').then((m) => ({ default: m.Sim })));

const Analytics = lazy(() => import('./Analytics').then((m) => ({ default: m.Analytics })));

const Demo = lazy(() => import('./Demo').then((m) => ({ default: m.Demo })));

// /operator, /editor, /analytics, /sim and /demo, all behind the access key.
// The server sends this page for all of them.
const page = () => {
  if (location.pathname.startsWith('/editor')) return <Editor />;
  if (location.pathname.startsWith('/demo')) return <Demo />;
  if (location.pathname.startsWith('/analytics')) return <Analytics />;
  return location.pathname.startsWith('/sim') ? <Sim /> : <Operator />;
};
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AccessGate>
      <Suspense>{page()}</Suspense>
    </AccessGate>
  </StrictMode>,
);
