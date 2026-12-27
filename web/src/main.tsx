import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Analyser } from './analyser.ts';
import './tokens.css';
import { Screen } from './screen/Screen.tsx';
import { wholeFile } from './whole-file.ts';

const root = document.getElementById('root');
if (!root) throw new Error('index.html has no #root');

/** The page is usable before the core has loaded: its worker starts after the first paint. */
const firstPaint = new Promise<void>((done) => requestAnimationFrame(() => setTimeout(done)));

// Here and not in a component, so that there is only one.
const analyser = Promise.all([wholeFile(), firstPaint]).then(() => new Analyser());
createRoot(root).render(
  <StrictMode>
    <Screen analyser={analyser} />
  </StrictMode>,
);
