// Serves web/dist with the headers of build/headers.ts, so that what we test is what is deployed.
// It also records every request: the network test needs to know what really reached a server.
//
// Usage: node server/serve.ts [--host 127.0.0.1] [--port 4173] [--no-csp]

import { readFile } from 'node:fs/promises';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { networkInterfaces } from 'node:os';
import { extname, join, resolve, sep } from 'node:path';
import { parseArgs } from 'node:util';
import { CSP, headersFor } from '../build/headers.ts';

const WEB = resolve(import.meta.dirname, '..');

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.jpg': 'image/jpeg',
};

export type ServerOptions = { root?: string; host?: string; port?: number; csp?: boolean };
export type SeenRequest = { time: string; method: string; url: string; browser: string };
export type RunningServer = {
  port: number;
  /** Everything received since the start, in order. */
  requests: () => readonly SeenRequest[];
  close: () => Promise<void>;
};

/** Returns the content of a file inside `root`, or null for anything else. */
async function readInside(root: string, path: string): Promise<Buffer | null> {
  try {
    const file = resolve(join(root, decodeURIComponent(path)));
    if (!file.startsWith(root + sep)) return null;
    return await readFile(file);
  } catch {
    return null; // Missing file, folder, zero byte or invalid encoding.
  }
}

/** Order matters: Chrome also says Safari, and Edge also says Chrome. */
function browserFamily(userAgent = ''): string {
  const families: [RegExp, string][] = [
    [/Edg/, 'Edge'],
    [/Firefox|FxiOS/, 'Firefox'],
    [/Chrome|CriOS/, 'Chrome'],
    [/Safari/, 'Safari'],
  ];
  return families.find(([pattern]) => pattern.test(userAgent))?.[1] ?? 'other';
}

export async function startServer(options: ServerOptions = {}): Promise<RunningServer> {
  const { host = '127.0.0.1', port = 4173, csp = true } = options;
  const root = resolve(options.root ?? join(WEB, 'dist'));
  const seen: SeenRequest[] = [];

  async function answer(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const { method = '', url = '/' } = request;
    const entry = {
      time: new Date().toISOString(),
      method,
      url,
      browser: browserFamily(request.headers['user-agent']),
    };
    seen.push(entry);
    console.log(entry.time, method, url, entry.browser);

    const path = url.split('?')[0] ?? '/';
    const isPage = path === '/' || path === '/index.html';
    const file = isPage ? '/index.html' : path;
    const content = await readInside(root, file);
    // Any other answer has the headers of the page 404, like on the host.
    const notFound = await readFile(join(root, '404.html'));
    const headers = headersFor(String(isPage && content ? content : notFound));
    if (!csp) delete headers[CSP];
    for (const [key, value] of Object.entries(headers)) response.setHeader(key, value);

    if (method !== 'GET' && method !== 'HEAD') {
      response.writeHead(405, { allow: 'GET, HEAD' }).end();
      return;
    }
    const body = content ?? notFound;
    const type = content ? MIME_TYPES[extname(file)] : MIME_TYPES['.html'];
    response.writeHead(content ? 200 : 404, {
      'content-type': type ?? 'application/octet-stream',
      'content-length': body.length,
    });
    response.end(method === 'HEAD' ? undefined : body);
  }

  const server = createServer(answer);
  await new Promise<void>((done, fail) => {
    server.once('error', fail);
    server.listen(port, host, done);
  });

  return {
    port: (server.address() as AddressInfo).port,
    requests: () => seen,
    close: () =>
      new Promise((done) => {
        server.close(() => done());
        server.closeAllConnections();
      }),
  };
}

/** The addresses of this machine on the local network, for a phone on the same Wi-Fi. */
function localAddresses(): string[] {
  return Object.values(networkInterfaces())
    .flatMap((addresses) => addresses ?? [])
    .filter(({ family, internal }) => family === 'IPv4' && !internal)
    .map(({ address }) => address);
}

if (import.meta.main) {
  const { values } = parseArgs({
    options: {
      host: { type: 'string', default: '127.0.0.1' },
      port: { type: 'string', default: '4173' },
      'no-csp': { type: 'boolean', default: false },
    },
  });
  const { host } = values;
  const { port } = await startServer({ host, port: Number(values.port), csp: !values['no-csp'] });
  const names = host === '0.0.0.0' ? ['127.0.0.1', ...localAddresses()] : [host];
  for (const name of names) console.log(`Open http://${name}:${port}/`);
  if (values['no-csp']) console.log('Warning: the CSP is off.');
}
