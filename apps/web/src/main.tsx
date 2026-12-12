import { lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { Operator } from './Operator';
import './style.css';

// The editor carries the video player, so it loads only when asked for.
const Editor = lazy(() => import('./editor/Editor').then((m) => ({ default: m.Editor })));

// /operator and /editor; /sim comes later. The server sends this page for both.
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Suspense>{location.pathname.startsWith('/editor') ? <Editor /> : <Operator />}</Suspense>
  </StrictMode>,
);
