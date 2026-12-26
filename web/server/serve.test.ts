import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, test, vi } from 'vitest';
import { CSP, headersFor } from '../build/headers.ts';
import { type RunningServer, startServer } from './serve.ts';

const PAGE = '<style>a{}</style><script>1</script>';
const NOT_FOUND = '<style>b{}</style>Nothing here';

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

/** Node gives the names in lower case. */
const asReceived = (headers: Record<string, string>) =>
  Object.fromEntries(Object.entries(headers).map(([key, value]) => [key.toLowerCase(), value]));

beforeAll(async () => {
  vi.spyOn(console, 'log').mockImplementation(() => {});
  folder = await mkdtemp(join(tmpdir(), 'contrejour-'));
  await mkdir(join(folder, 'dist/folder'), { recursive: true });
  await mkdir(join(folder, 'dist-private'));
  await writeFile(join(folder, 'dist/index.html'), PAGE);
  await writeFile(join(folder, 'dist/404.html'), NOT_FOUND);
  await writeFile(join(folder, 'dist/og.jpg'), 'image');
  await writeFile(join(folder, 'secret.txt'), 'secret');
  await writeFile(join(folder, 'dist-private/secret.txt'), 'secret');
  server = await startServer({ root: join(folder, 'dist'), port: 0 });
});

afterAll(async () => {
  await server.close();
  await rm(folder, { recursive: true });
});

test.each(['/', '/index.html', '/?lang=fr'])('serves the page at %s', async (path) => {
  const { status, headers, body } = await get(path);
  expect(status).toBe(200);
  expect(body).toBe(PAGE);
  expect(headers).toMatchObject({
    ...asReceived(headersFor(PAGE)),
    'content-type': 'text/html; charset=utf-8',
  });
});

test('serves the image, with the headers of the page 404', async () => {
  const { status, headers } = await get('/og.jpg');
  expect(status).toBe(200);
  expect(headers).toMatchObject({
    ...asReceived(headersFor(NOT_FOUND)),
    'content-type': 'image/jpeg',
  });
});

test.each([
  '/../secret.txt',
  '/folder/../../secret.txt',
  '/%2e%2e/secret.txt',
  '/..%2fsecret.txt',
  '/../dist-private/secret.txt',
  '/%00',
  '/%zz',
  '/folder',
  '/missing.js',
])('answers 404 to %s', async (path) => {
  const { status, headers, body } = await get(path);
  expect(status).toBe(404);
  expect(body).toBe(NOT_FOUND);
  expect(headers).toMatchObject({
    ...asReceived(headersFor(NOT_FOUND)),
    'content-type': 'text/html; charset=utf-8',
  });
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
  expect(headers).not.toHaveProperty(CSP.toLowerCase());
  expect(headers).toHaveProperty('x-content-type-options');
});
