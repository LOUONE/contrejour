import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { changeBlock } from '../build/page.ts';

const DIST = resolve(import.meta.dirname, '../dist');

/**
 * Firefox refuses `import()` in code that a debugger runs in a worker, and Playwright is a
 * debugger. So the worker needs a line of its own that calls it. We add that line to a temporary
 * copy of the build: the shipped app never contains it. The headers stay the same, because the code
 * of the worker is data for the page.
 */
const IMPORT_ON_DEMAND = `
addEventListener('test-import', (event) => import(event.data));`;

/** Copies web/dist to a temporary folder and changes the page. */
export function changedCopy(change: (html: string) => string) {
  const root = mkdtempSync(join(tmpdir(), 'contrejour-e2e-'));
  cpSync(DIST, root, { recursive: true });
  const page = join(root, 'index.html');
  writeFileSync(page, change(readFileSync(page, 'utf8')));
  return { root, remove: () => rmSync(root, { recursive: true }) };
}

/** A copy with the line above in the worker. */
export const instrumentedCopy = () =>
  changedCopy((html) => changeBlock(html, 'engine', (code) => code + IMPORT_ON_DEMAND));
