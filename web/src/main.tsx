import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Analyser } from './analyser.ts';
import './tokens.css';
import { Screen } from './screen/Screen.tsx';

const root = document.getElementById('root');
if (!root) throw new Error('index.html has no #root');

/**
 * Safari runs this script before the stylesheet has arrived, and the page measures itself as soon as
 * it starts. The other browsers wait. If the stylesheet never comes, the page starts without it.
 */
async function stylesheet(): Promise<void> {
  const link = document.querySelector<HTMLLinkElement>('link[rel="stylesheet"]');
  if (!link || link.sheet) return;
  await new Promise((done) => {
    link.addEventListener('load', done);
    link.addEventListener('error', done);
  });
}

/** The page is usable before the core has loaded: its worker starts after the first paint. */
const firstPaint = () => new Promise<void>((done) => requestAnimationFrame(() => setTimeout(done)));

await stylesheet();
// Here and not in a component, so that there is only one.
const analyser = firstPaint().then(() => new Analyser());
createRoot(root).render(
  <StrictMode>
    <Screen analyser={analyser} />
  </StrictMode>,
);
