import { cpSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const DIST = resolve(import.meta.dirname, '../dist-prototype');

/**
 * Firefox refuses `import()` in code that a debugger runs in a worker, and Playwright is a
 * debugger. So the worker needs a line of its own that calls it. We add that line to a temporary
 * copy of the build: the shipped app never contains it.
 */
const IMPORT_ON_DEMAND = `
addEventListener('test-import', (event) => import(event.data));`;

/** Copies web/dist-prototype to a temporary folder and adds the line above to the worker. */
export function instrumentedCopy(): { root: string; remove: () => void } {
  const root = mkdtempSync(join(tmpdir(), 'contrejour-e2e-'));
  cpSync(DIST, root, { recursive: true });
  const [worker] = readdirSync(join(root, 'assets')).filter((name) => /^worker-.*\.js$/.test(name));
  if (!worker) throw new Error('No worker in web/dist-prototype. Run make build-prototype first.');
  writeFileSync(join(root, 'assets', worker), IMPORT_ON_DEMAND, { flag: 'a' });
  return { root, remove: () => rmSync(root, { recursive: true }) };
}
