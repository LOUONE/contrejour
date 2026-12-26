import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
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

await stylesheet();
createRoot(root).render(
  <StrictMode>
    <Screen />
  </StrictMode>,
);
