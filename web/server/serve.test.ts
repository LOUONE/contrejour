import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, test, vi } from 'vitest';
import { type RunningServer, startServer } from './serve.ts';

let folder: string;
let server: RunningServer;

/** fetch cleans "/../" before sending it, so traversal needs a raw request. */
function get(path: string, options: { method?: string; port?: number } = {}) {
  const { method = 'GET', port = server.port } = options;
  return new Promise<{ status: number; headers: Record<string, unknown>; body: string }>(
    (resolve, reject) => {
      const headers = { 'user-agent': 'Mozilla/5.0 (iPhone) Version/27.0 Safari/604.1' };
      request({ host: '127.0.0.1', port, path, method, headers }, (response) => {
        let body = '';
        response.on('data', (chunk) => {
          body += chunk;
        });
        response.on('end', () =>
          resolve({ status: response.statusCode ?? 0, headers: response.headers, body }),
        );
      })
        .on('error', reject)
        .end();
    },
  );
}

beforeAll(async () => {
  vi.spyOn(console, 'log').mockImplementation(() => {});
  folder = await mkdtemp(join(tmpdir(), 'contrejour-'));
  await mkdir(join(folder, 'dist/assets'), { recursive: true });
  await mkdir(join(folder, 'dist-private'));
  await writeFile(join(folder, 'dist/index.html'), 'home');
  await writeFile(join(folder, 'dist/assets/app.js'), 'code');
  await writeFile(join(folder, 'secret.txt'), 'secret');
  await writeFile(join(folder, 'dist-private/secret.txt'), 'secret');
  server = await startServer({ root: join(folder, 'dist'), port: 0 });
});

afterAll(async () => {
  await server.close();
  await rm(folder, { recursive: true });
});

test('serves the page with the headers of vercel.json', async () => {
  const { status, headers, body } = await get('/');
  expect(status).toBe(200);
  expect(body).toBe('home');
  expect(headers).toMatchObject({
    'content-type': 'text/html; charset=utf-8',
    'cache-control': 'no-cache',
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'no-referrer',
    'cross-origin-opener-policy': 'same-origin',
    'permissions-policy': 'camera=(), microphone=(), geolocation=()',
  });
  expect(headers['content-security-policy']).toContain("connect-src 'none'");
});

test('serves the assets with the CSP and a long cache', async () => {
  const { headers } = await get('/assets/app.js?v=1');
  expect(headers).toMatchObject({
    'content-type': 'text/javascript; charset=utf-8',
    'cache-control': 'public, max-age=31536000, immutable',
  });
  expect(headers['content-security-policy']).toContain("default-src 'none'");
});

test.each([
  '/../secret.txt',
  '/assets/../../secret.txt',
  '/%2e%2e/secret.txt',
  '/..%2fsecret.txt',
  '/../dist-private/secret.txt',
  '/%00',
  '/%zz',
  '/assets',
  '/missing.js',
])('answers 404 to %s', async (path) => {
  const { status, headers, body } = await get(path);
  expect(status).toBe(404);
  expect(body).not.toContain('secret');
  expect(headers).toHaveProperty('content-security-policy');
});

test('refuses other methods, but records them', async () => {
  const { status } = await get('/leak?data=1', { method: 'POST' });
  expect(status).toBe(405);
  expect(server.requests().at(-1)).toEqual({
    time: expect.stringMatching(/^\d{4}-\d\d-\d\dT/),
    method: 'POST',
    url: '/leak?data=1',
    browser: 'Safari',
  });
});

test('removes only the CSP when asked', async () => {
  const open = await startServer({ root: join(folder, 'dist'), port: 0, csp: false });
  const { headers } = await get('/', { port: open.port });
  await open.close();
  expect(headers).not.toHaveProperty('content-security-policy');
  expect(headers).toHaveProperty('x-content-type-options');
});
