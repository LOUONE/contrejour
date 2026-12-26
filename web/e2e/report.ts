// Writes docs/reports/zero-network.md from what the tests measured. Never edit that file by hand.

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { brotliCompressSync, gzipSync } from 'node:zlib';
import type { Reporter, TestCase, TestResult } from '@playwright/test/reporter';
import { CSP, headersFor } from '../build/headers.ts';
import { attempts, type Place } from './attempts.ts';
import type { BrowserName } from './expected.ts';
import type { Result, Target } from './run-attempts.ts';

const REPORT = resolve(import.meta.dirname, '../../docs/reports/zero-network.md');
const PAGE = resolve(import.meta.dirname, '../dist/index.html');
const BROWSERS: BrowserName[] = ['chromium', 'firefox', 'webkit'];
const TITLES = { chromium: 'Chromium', firefox: 'Firefox', webkit: 'WebKit' };
const NAMES = [...new Set(attempts.map(({ name }) => name))];

type Normal = { browser: BrowserName; mode: string; received: number };
type Run = { browser: BrowserName; version: string; results: Result[] };

function table(header: string[], rows: (string | number)[][]): string {
  const line = (cells: (string | number)[]) => `| ${cells.join(' | ')} |`;
  return [line(header), line(header.map(() => '---')), ...rows.map(line)].join('\n');
}

function verdict(run: Run | undefined, name: string, place: Place, target: Target): string {
  const same = (one: Result) => one.name === name && one.place === place && one.target === target;
  const found = run?.results.find(same)?.verdict ?? '-';
  return found === 'LEAKS' ? '**LEAKS**' : found;
}

export default class ZeroNetworkReport implements Reporter {
  readonly #normal: Normal[] = [];
  readonly #runs: Run[] = [];

  onTestEnd(test: TestCase, result: TestResult): void {
    const browser = test.parent.project()?.name as BrowserName;
    for (const { name, body } of result.attachments) {
      if (name !== 'normal' && name !== 'attempts') continue;
      const data = { browser, ...JSON.parse(body?.toString() ?? '{}') };
      if (name === 'normal') this.#normal.push(data);
      else this.#runs.push(data);
    }
  }

  onEnd(): void {
    // Three browsers, and for normal use online and offline.
    if (this.#runs.length !== 3 || this.#normal.length !== 6) {
      console.log('The run is not complete, so the report is not written.');
      return;
    }
    mkdirSync(dirname(REPORT), { recursive: true });
    writeFileSync(REPORT, this.#text());
    console.log(`Wrote ${REPORT}`);
  }

  #run(browser: BrowserName): Run | undefined {
    return this.#runs.find((run) => run.browser === browser);
  }

  #allAttempts(target: Target): string {
    const rows = NAMES.map((name) => [
      name,
      ...BROWSERS.flatMap((browser) =>
        (['page', 'worker'] as const).map((place) =>
          verdict(this.#run(browser), name, place, target),
        ),
      ),
    ]).filter((row) => row.slice(1).some((cell) => cell !== '-'));
    const columns = BROWSERS.flatMap((name) => [
      `${TITLES[name]}, page`,
      `${TITLES[name]}, worker`,
    ]);
    return table(['Attempt', ...columns], rows);
  }

  #counts(): string {
    const rows = BROWSERS.map((browser) => {
      const results = this.#run(browser)?.results ?? [];
      const count = (wanted: string) => results.filter((one) => one.verdict === wanted).length;
      return [TITLES[browser], count('LEAKS'), count('blocked'), count('not proven')];
    });
    return table(['Browser', 'LEAKS', 'blocked', 'not proven'], rows);
  }

  #normalUse(): string {
    const rows = BROWSERS.map((browser) => [
      TITLES[browser],
      ...['online', 'offline'].map(
        (mode) =>
          this.#normal.find((one) => one.browser === browser && one.mode === mode)?.received ?? '-',
      ),
    ]);
    return table(['Browser', 'online', 'offline'], rows);
  }

  #sizes(): string {
    const page = readFileSync(PAGE);
    const gzip = gzipSync(page, { level: 9 }).length;
    return table(['Raw', 'gzip', 'brotli'], [[page.length, gzip, brotliCompressSync(page).length]]);
  }

  #text(): string {
    const versions = BROWSERS.map((name) => [TITLES[name], this.#run(name)?.version ?? '-']);
    const policy = headersFor(readFileSync(PAGE, 'utf8'))[CSP] ?? '';
    return `# What can leave the page

Written by \`make e2e\` on ${new Date().toISOString().slice(0, 10)}. Do not edit it by hand.

Contrejour promises that an email never leaves the device. This report checks how far that is true.

The page under test is the one that we deploy: one HTML file, \`web/dist/index.html\`, with the same
headers. Its Content Security Policy (CSP) is the list of what the browser lets it load:

\`\`\`
${policy.replaceAll('; ', ';\n')}
\`\`\`

The script and the style are inside the page, and each one is allowed by the hash of its content. The
code of the worker is inside too. So no address of our own site is allowed, not even for a script.

${table(['Browser', 'Version'], versions)}

These are the builds that come with Playwright. WebKit is the engine of Safari, not Safari itself.

## How to read it

The test plays the attacker: it runs its own code in the page and in the worker, and tries to send
data out. Three receivers write down what reaches them: our own site, another server, and a UDP
socket. Only what they received counts.

- **LEAKS**: it reached a receiver, with our CSP in place.
- blocked: it reached a receiver without the CSP, and not with it.
- not proven: it never reached a receiver, even without the CSP. This does not mean blocked. The
  browser may not support it, another rule may stop it, or our receivers may not see it.
- \\-: this attempt does not exist there.

The list of attempts is not complete. It is the list of the ways we thought of.

## Normal use

Requests, connections and packets received once the core was ready, while the page showed an example
and then opened a file.

${this.#normalUse()}

## The result in numbers

Number of attempts for each result. The next two sections show them one by one.

${this.#counts()}

Three ways out remain, and no CSP closes them today: the page can go to another address, it can use
WebRTC, and it can ask the browser to connect to a server early. Hostile code would need to be in our page
to use them. None of them works from the worker, where the email is read.

## Attempts to reach another server

${this.#allAttempts('other')}

\`link preconnect\` opens a connection without a request: the data would be in the host name.
\`link dns-prefetch\` only sends a DNS query, and our receivers cannot see those.

## Attempts to reach our own site

The data would end up in the logs of our host. A CSP does not look at the query string, so a policy that
allows our own site would let these pass. Ours does not.

${this.#allAttempts('own')}

## Size of the page

In bytes:

${this.#sizes()}
`;
  }
}
