// Experiment, not adopted: the same app in one HTML file, under a CSP that never says 'self'.
//
// With 'self', the page may load a file from our own site, and the CSP does not look at the query
// string: /x.js?secret passes. Here the scripts and the styles are inside the page and allowed by
// their hash, and the worker starts from a blob: URL whose code the page carries.

import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { resolve } from 'node:path';
import type { Site } from '../run-attempts.ts';

export const DIST = resolve(import.meta.dirname, '../../dist');

const hash = (text: string) => `'sha256-${createHash('sha256').update(text).digest('base64')}'`;

/** Replaces exactly one match, or fails: a change in Vite's output must not pass unseen. */
function replaceOnce(text: string, pattern: RegExp, replacement: string): string {
  const count = text.match(new RegExp(pattern, 'g'))?.length ?? 0;
  if (count !== 1) throw new Error(`Expected one ${pattern}, found ${count}`);
  // A function, because a string would give a meaning to "$&".
  return text.replace(pattern, () => replacement);
}

/** `root` is a build of the site, web/dist or a copy. */
export function buildStrictVariant(root: string): { html: string; csp: string } {
  const assets = resolve(root, 'assets');
  const read = (pattern: RegExp) => {
    const [name, ...others] = readdirSync(assets).filter((file) => pattern.test(file));
    if (!name || others.length > 0) throw new Error(`Expected one file for ${pattern}`);
    return readFileSync(resolve(assets, name), 'utf8');
  };
  // Without 'self', the page cannot load a font, so the fonts are inside too.
  const style = read(/^index-.*\.css$/).replace(/url\(\/assets\/([^)]+\.woff2)\)/g, (_, name) => {
    const font = readFileSync(resolve(assets, name)).toString('base64');
    return `url(data:font/woff2;base64,${font})`;
  });
  if (style.includes('/assets/')) throw new Error('A file of the stylesheet is not inlined.');
  // "<" is escaped so that the HTML parser cannot see a tag inside the string.
  const workerCode = JSON.stringify(read(/^worker-.*\.js$/)).replaceAll('<', '\\u003c');
  const script = replaceOnce(
    read(/^index-.*\.js$/),
    /new URL\(`\/assets\/worker-[^`]+`,``\+import\.meta\.url\)/,
    `URL.createObjectURL(new Blob([${workerCode}],{type:"text/javascript"}))`,
  );
  if (/<\/script|<!--/i.test(script)) throw new Error('The script cannot be inlined as is.');

  let html = readFileSync(resolve(root, 'index.html'), 'utf8');
  html = replaceOnce(
    html,
    /<script type="module"[^>]*><\/script>/,
    `<script type="module">${script}</script>`,
  );
  html = replaceOnce(html, /<link rel="stylesheet"[^>]*>/, `<style>${style}</style>`);

  const csp = [
    "default-src 'none'",
    `script-src ${hash(script)} 'wasm-unsafe-eval'`,
    `style-src ${hash(style)}`,
    'worker-src blob:',
    'font-src data:',
    'img-src data:',
    "connect-src 'none'",
    "form-action 'none'",
    "base-uri 'none'",
    "frame-ancestors 'none'",
    "webrtc 'block'",
  ].join('; ');
  return { html, csp };
}

/** Serves the page at / and 404 elsewhere. Logs every request, like our site server. */
export async function serveStrictVariant(options: { root: string; csp: boolean }) {
  const { html, csp } = buildStrictVariant(options.root);
  const seen: { url: string }[] = [];
  const server = createServer(({ url = '' }, response) => {
    seen.push({ url });
    if (options.csp) response.setHeader('content-security-policy', csp);
    response.setHeader('cross-origin-opener-policy', 'same-origin');
    const found = url.split('?')[0] === '/';
    response.writeHead(found ? 200 : 404, { 'content-type': 'text/html; charset=utf-8' });
    response.end(found ? html : 'Not found');
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const site: Site = { port: (server.address() as AddressInfo).port, requests: () => seen };
  return {
    ...site,
    async close() {
      server.close();
      server.closeAllConnections();
    },
  };
}
