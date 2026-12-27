// Builds the site in web/dist: one HTML file, which holds everything the page needs, the page for a
// wrong address, and the image that other sites show next to a link. Then writes the same files in
// .vercel/output, with the headers, for `vercel deploy --prebuilt`.
//
// Usage: npm run build

import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Script } from 'node:vm';
import { build } from 'vite';
import { dataBlock, fill, inlineScript, inlineStyle, notice } from './page.ts';
import { outputConfig } from './vercel.ts';

const WEB = resolve(import.meta.dirname, '..');
const DIST = resolve(WEB, 'dist');
const OUTPUT = resolve(WEB, '../.vercel/output');
const ARTIFACT = resolve(WEB, '../artifact');

/** Other sites need a full address for the image of a link. The page itself never loads it. */
const SITE_URL = 'https://contrejour-lemon.vercel.app';

/** Bundles a file and all that it imports, in one classic script and one stylesheet. */
async function bundle(entry: string): Promise<{ code: string; css: string }> {
  const result = await build({
    root: WEB,
    configFile: resolve(WEB, 'vite.config.ts'),
    logLevel: 'warn',
    build: {
      write: false,
      cssCodeSplit: false,
      // The fonts go in the style.
      assetsInlineLimit: Number.POSITIVE_INFINITY,
      modulePreload: false,
      rolldownOptions: { input: resolve(WEB, entry), output: { format: 'iife' } },
    },
  });
  if (!('output' in result)) throw new Error('Vite gave more than one bundle.');
  let code = '';
  let css = '';
  for (const file of result.output) {
    if (file.type === 'chunk' && !code) code = file.code.trim();
    else if (file.type === 'asset' && file.fileName.endsWith('.css') && !css) {
      css = String(file.source).trim();
    } else throw new Error(`One more file than expected: ${file.fileName}`);
  }
  return { code, css };
}

const licenceOf = (name: string) =>
  `${name}\n\n${readFileSync(resolve(WEB, 'node_modules', name, 'LICENSE'), 'utf8').trim()}`;

const LICENCES = [
  'Contrejour, MIT licence, Louis Forrer. This file also contains:',
  ...[
    '@fontsource-variable/schibsted-grotesk',
    '@fontsource-variable/atkinson-hyperlegible-mono',
    'react',
    'react-dom',
  ].map(licenceOf),
  'The Public Suffix List, https://publicsuffix.org, Mozilla Public License 2.0',
  'Rust crates under the MIT licence, listed in Cargo.lock',
].join('\n\n----\n\n');

const [app, engine] = await Promise.all([bundle('src/main.tsx'), bundle('src/worker/worker.ts')]);
const template = readFileSync(resolve(WEB, 'index.html'), 'utf8');
const html = fill(template.replaceAll('%SITE_URL%', SITE_URL), {
  style: inlineStyle(app.css),
  script: inlineScript(app.code),
  data: [
    dataBlock('engine', engine.code),
    dataBlock('model', readFileSync(resolve(ARTIFACT, 'model.json'), 'utf8')),
    dataBlock('vocabulary', readFileSync(resolve(ARTIFACT, 'vocab.bin'), 'base64')),
  ].join('\n'),
  licences: notice(LICENCES),
});
// Outside a string, the escapes of page.ts would break the code. This compiles it without running it.
for (const code of [inlineScript(app.code), dataBlock('engine', engine.code)]) {
  new Script(code.slice(code.indexOf('>') + 1, code.lastIndexOf('<')));
}

const notFound = readFileSync(resolve(WEB, '404.html'), 'utf8');

rmSync(DIST, { recursive: true, force: true });
cpSync(resolve(WEB, 'public'), DIST, { recursive: true });
writeFileSync(resolve(DIST, 'index.html'), html);
writeFileSync(resolve(DIST, '404.html'), notFound);

rmSync(OUTPUT, { recursive: true, force: true });
mkdirSync(OUTPUT, { recursive: true });
cpSync(DIST, resolve(OUTPUT, 'static'), { recursive: true });
const config = outputConfig(html, notFound);
writeFileSync(resolve(OUTPUT, 'config.json'), `${JSON.stringify(config, null, 2)}\n`);
