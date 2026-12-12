import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Operator } from './Operator';
import './style.css';

// /operator is the only page so far; /editor and /sim come later.
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Operator />
  </StrictMode>,
);
