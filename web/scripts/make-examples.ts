// Runs the core on the example emails of src/examples, and writes their reports in reports.json. The
// page opens with one of them, before the core has loaded. `make wasm` first, then: npm run examples
//
// The emails are made up. Run this again when the core or the model changes: a test compares.

import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Core, initSync } from '../src/generated/contrejour_wasm.js';
import { EMAILS, LANGUAGES } from '../src/screen/options.ts';

const WEB = resolve(import.meta.dirname, '..');
const EXAMPLES = resolve(WEB, 'src/examples');
export const REPORTS = resolve(EXAMPLES, 'reports.json');

/** The content of reports.json: the languages, then the emails. */
export function makeReports(): string {
  initSync({ module: readFileSync(resolve(WEB, 'src/generated/contrejour_wasm_bg.wasm')) });
  const artifact = resolve(WEB, '../artifact');
  const core = new Core(
    readFileSync(resolve(artifact, 'model.json')),
    readFileSync(resolve(artifact, 'vocab.bin')),
  );
  const reports = Object.fromEntries(
    LANGUAGES.map((lang) => [
      lang,
      Object.fromEntries(
        EMAILS.map((name) => {
          const email = readFileSync(resolve(EXAMPLES, `${name}.${lang}.eml`));
          return [name, JSON.parse(core.analyse(email))];
        }),
      ),
    ]),
  );
  core.free();
  return `${JSON.stringify(reports, null, 2)}\n`;
}

if (import.meta.main) {
  writeFileSync(REPORTS, makeReports());
  console.log(`Wrote ${REPORTS}`);
}
