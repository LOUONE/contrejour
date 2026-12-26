// The only place where the HTTP headers are written. The build gives them to the host, and the local
// server sends the same ones.

import { createHash } from 'node:crypto';
import { inlineContents } from './page.ts';

export const CSP = 'Content-Security-Policy';

const hashesOf = (html: string, tag: 'script' | 'style') =>
  inlineContents(html, tag)
    .map((text) => `'sha256-${createHash('sha256').update(text).digest('base64')}'`)
    .join(' ');

/**
 * No 'self': a CSP does not look at the query string, so our own site could receive data in an address.
 * A page without a script gets no permission to run anything.
 */
function contentSecurityPolicy(html: string): string {
  const script = hashesOf(html, 'script');
  const forTheApp = [
    `script-src ${script} 'wasm-unsafe-eval'`,
    // The page carries the code of its worker.
    'worker-src blob:',
    'font-src data:',
  ];
  return [
    "default-src 'none'",
    ...(script ? forTheApp : []),
    `style-src ${hashesOf(html, 'style')}`,
    // The icon of the tab.
    'img-src data:',
    "connect-src 'none'",
    "form-action 'none'",
    "base-uri 'none'",
    "frame-ancestors 'none'",
    // No browser obeys yet.
    "webrtc 'block'",
  ].join('; ');
}

/** Strict-Transport-Security is not here because Vercel sends it by itself. */
export const headersFor = (html: string): Record<string, string> => ({
  [CSP]: contentSecurityPolicy(html),
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  'Cache-Control': 'no-cache',
});
