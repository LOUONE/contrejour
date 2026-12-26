// Writes docs/reports/zero-network.md from what the tests measured. Never edit that file by hand.

import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { brotliCompressSync, gzipSync } from 'node:zlib';
import type { Reporter, TestCase, TestResult } from '@playwright/test/reporter';
import { attempts, type Place } from './attempts.ts';
import type { BrowserName, Variant } from './expected.ts';
import type { Result, Target } from './run-attempts.ts';
import { buildStrictVariant, DIST } from './strict-variant/build.ts';

const REPORT = resolve(import.meta.dirname, '../../docs/reports/zero-network.md');
const BROWSERS: BrowserName[] = ['chromium', 'firefox', 'webkit'];
const TITLES = { chromium: 'Chromium', firefox: 'Firefox', webkit: 'WebKit' };
const NAMES = [...new Set(attempts.map(({ name }) => name))];

type Normal = { browser: BrowserName; variant: Variant; mode: string; received: number };
type Run = { browser: BrowserName; variant: Variant; version: string; results: Result[] };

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
    // Three browsers, two variants, and for normal use online and offline.
    if (this.#runs.length !== 6 || this.#normal.length !== 12) {
      console.log('The run is not complete, so the report is not written.');
      return;
    }
    mkdirSync(dirname(REPORT), { recursive: true });
    writeFileSync(REPORT, this.#text());
    console.log(`Wrote ${REPORT}`);
  }

  #run(browser: BrowserName, variant: Variant): Run | undefined {
    return this.#runs.find((run) => run.browser === browser && run.variant === variant);
  }

  #allAttempts(target: Target): string {
    const rows = NAMES.map((name) => [
      name,
      ...BROWSERS.flatMap((browser) =>
        (['page', 'worker'] as const).map((place) =>
          verdict(this.#run(browser, 'current'), name, place, target),
        ),
      ),
    ]).filter((row) => row.slice(1).some((cell) => cell !== '-'));
    const columns = BROWSERS.flatMap((name) => [
      `${TITLES[name]}, page`,
      `${TITLES[name]}, worker`,
    ]);
    return table(['Attempt', ...columns], rows);
  }

  #strictLeaks(): string {
    const rows = (['other', 'own'] as const).flatMap((target) =>
      (['page', 'worker'] as const).flatMap((place) =>
        NAMES.map((name) => [
          name,
          target === 'other' ? 'another server' : 'our own site',
          place,
          ...BROWSERS.map((browser) => verdict(this.#run(browser, 'strict'), name, place, target)),
        ]).filter((row) => row.includes('**LEAKS**')),
      ),
    );
    return table(['Attempt', 'To', 'From', ...BROWSERS.map((name) => TITLES[name])], rows);
  }

  #counts(): string {
    const variants: Variant[] = ['current', 'strict'];
    const rows = variants.flatMap((variant) =>
      BROWSERS.map((browser) => {
        const results = this.#run(browser, variant)?.results ?? [];
        const count = (wanted: string) => results.filter((one) => one.verdict === wanted).length;
        const cells = [count('LEAKS'), count('blocked'), count('not proven')];
        return [variant, TITLES[browser], ...cells];
      }),
    );
    return table(['CSP', 'Browser', 'LEAKS', 'blocked', 'not proven'], rows);
  }

  #normalUse(): string {
    const rows = BROWSERS.map((browser) => [
      TITLES[browser],
      ...(['current', 'strict'] as const).flatMap((variant) =>
        ['online', 'offline'].map(
          (mode) =>
            this.#normal.find(
              (one) => one.browser === browser && one.variant === variant && one.mode === mode,
            )?.received ?? '-',
        ),
      ),
    ]);
    const columns = ['current, online', 'current, offline', 'strict, online', 'strict, offline'];
    return table(['Browser', ...columns], rows);
  }

  #sizes(): string {
    const files = readdirSync(DIST, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => readFileSync(resolve(entry.parentPath, entry.name)));
    const row = (name: string, contents: Buffer[]) => {
      const total = (size: (content: Buffer) => number) =>
        contents.reduce((sum, content) => sum + size(content), 0);
      return [
        name,
        contents.length,
        total((content) => content.length),
        total((content) => gzipSync(content, { level: 9 }).length),
        total((content) => brotliCompressSync(content).length),
      ];
    };
    return table(
      ['Build', 'Files', 'Raw', 'gzip', 'brotli'],
      [row('current', files), row('strict', [Buffer.from(buildStrictVariant(DIST).html)])],
    );
  }

  #text(): string {
    const versions = BROWSERS.map((name) => [
      TITLES[name],
      this.#run(name, 'current')?.version ?? '-',
    ]);
    return `# What can leave the page

Written by \`make e2e\` on ${new Date().toISOString().slice(0, 10)}. Do not edit it by hand.

The page under test is the prototype of phase 0, from \`web/dist-prototype\`, served with the headers of
\`vercel.json\`. It is not the page that we deploy.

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

Requests, connections and packets received after the page said it was ready, while it read the
example and then a file.

${this.#normalUse()}

## Attempts to reach another server

${this.#allAttempts('other')}

\`link preconnect\` opens a connection without a request: the data would be in the host name.
\`link dns-prefetch\` only sends a DNS query, and our receivers cannot see those.

## Attempts to reach our own site

The data would end up in the logs of our host. The CSP allows \`'self'\` for scripts, styles, fonts,
workers and the manifest, and it does not look at the query string.

${this.#allAttempts('own')}

## A stricter CSP, as an experiment

The same app in one HTML file. Scripts and styles are allowed by their hash, the worker starts from a
\`blob:\` URL, and \`'self'\` is gone. It is not what we deploy. These are the leaks that remain:

${this.#strictLeaks()}

Number of attempts for each result:

${this.#counts()}

Size in bytes:

${this.#sizes()}
`;
  }
}
