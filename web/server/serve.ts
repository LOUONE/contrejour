// Serves web/dist with the headers of vercel.json, so that what we test is what is deployed.
// It also records every request: the network test needs to know what really reached a server.
//
// Usage: node server/serve.ts [--host 127.0.0.1] [--port 4173] [--no-csp]

import { readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { networkInterfaces } from 'node:os';
import { extname, join, resolve, sep } from 'node:path';
import { parseArgs } from 'node:util';

const WEB = resolve(import.meta.dirname, '..');
const CSP = 'content-security-policy';

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm',
};

type HeaderRule = { source: string; headers: { key: string; value: string }[] };

export type ServerOptions = { root?: string; host?: string; port?: number; csp?: boolean };
export type SeenRequest = { time: string; method: string; url: string; browser: string };
export type RunningServer = {
  port: number;
  /** Everything received since the start, in order. */
  requests: () => readonly SeenRequest[];
  close: () => Promise<void>;
};

/** Handles the only two patterns we use: a plain path, and `(.*)` for "anything". */
function toRegExp(source: string): RegExp {
  const parts = source.split('(.*)');
  if (parts.some((part) => /[():*?+{}\\]/.test(part))) {
    throw new Error(`vercel.json: this server does not understand the source ${source}`);
  }
  return new RegExp(`^${parts.map((part) => part.replaceAll('.', '\\.')).join('.*')}$`);
}

function loadHeaderRules(csp: boolean) {
  const config: { headers: HeaderRule[] } = JSON.parse(
    readFileSync(resolve(WEB, '../vercel.json'), 'utf8'),
  );
  return config.headers.map(({ source, headers }) => ({
    pattern: toRegExp(source),
    headers: headers.filter(({ key }) => csp || key.toLowerCase() !== CSP),
  }));
}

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
  const rules = loadHeaderRules(csp);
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
    for (const rule of rules) {
      if (!rule.pattern.test(path)) continue;
      for (const { key, value } of rule.headers) response.setHeader(key, value);
    }

    if (method !== 'GET' && method !== 'HEAD') {
      response.writeHead(405, { allow: 'GET, HEAD' }).end();
      return;
    }
    const file = path === '/' ? '/index.html' : path;
    const content = await readInside(root, file);
    if (!content) {
      response.writeHead(404, { 'content-type': 'text/plain' }).end('Not found\n');
      return;
    }
    const type = MIME_TYPES[extname(file)] ?? 'application/octet-stream';
    response.writeHead(200, { 'content-type': type, 'content-length': content.length });
    response.end(method === 'HEAD' ? undefined : content);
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
