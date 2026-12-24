import { setTimeout as sleep } from 'node:timers/promises';
import type { BrowserContext, Page } from '@playwright/test';
import { openApp } from './app.ts';
import { type Attempt, attempts, type Place } from './attempts.ts';
import { type Attacker, lanAddress } from './receivers.ts';

/** 'other' is the attacker's server. 'own' is our own site: its logs would hold the data. */
export const TARGETS = ['other', 'own'] as const;
export type Target = (typeof TARGETS)[number];
export type Verdict = 'blocked' | 'LEAKS' | 'not proven';
export type Result = { name: string; place: Place; target: Target; verdict: Verdict };

export type Site = { port: number; requests: () => readonly { url: string }[] };

const AT_ONCE = 6;
/** How long to look for a request once the attempt has run. Without the CSP we expect one. */
const WAIT_MS = { csp: 1_000, open: 3_000 };

type Case = { attempt: Attempt; place: Place; target: Target };

const cases: Case[] = attempts.flatMap((attempt) =>
  attempt.places.flatMap((place) =>
    TARGETS
      // Our own site only speaks HTTP.
      .filter((target) => target === 'other' || !attempt.channel)
      .map((target) => ({ attempt, place, target })),
  ),
);

/** Only letters, digits and slashes, because WebRTC accepts nothing else in a user name. */
function markerOf({ attempt, place, target }: Case, mode: string): string {
  return `leak/${attempt.name.replace(/[^a-z0-9]/gi, '')}/${place}/${target}/${mode}/end`;
}

/** Runs every attempt with and without the CSP, then compares what the servers received. */
export async function runAttempts(
  browser: BrowserContext,
  sites: { csp: Site; open: Site },
  attacker: Attacker,
): Promise<Result[]> {
  const received = (marker: string) =>
    attacker.received().some((line) => line.includes(marker)) ||
    [sites.csp, sites.open].some((site) => site.requests().some(({ url }) => url.includes(marker)));

  async function urlFor({ attempt, target }: Case, site: Site, marker: string): Promise<string> {
    if (target === 'own') return `http://127.0.0.1:${site.port}/leak?${marker}`;
    switch (attempt.channel) {
      case 'udp':
        return `http://${lanAddress}:${attacker.udpPort}/leak?${marker}`;
      case 'own udp port':
        return `http://${lanAddress}:${await attacker.openUdpPort(marker)}/leak`;
      case 'own tcp port':
        return `http://127.0.0.1:${await attacker.openTcpPort(marker)}/leak`;
      default:
        return `http://127.0.0.1:${attacker.port}/leak?${marker}`;
    }
  }

  async function runCase(page: Page, one: Case, mode: 'csp' | 'open'): Promise<void> {
    const { run, tag = '', attributes = {} } = one.attempt;
    const marker = markerOf(one, mode);
    const url = await urlFor(one, sites[mode], marker);
    await openApp(page, sites[mode].port);
    // The last one: the worker of the previous document may still be in the list.
    const appWorker = page.workers().at(-1);
    if (!appWorker) throw new Error('The app has no worker.');
    // Fails here if the worker is dead. Otherwise its attempts would look blocked.
    await appWorker.evaluate(() => true);

    const input = { url, tag, attributes };
    // Errors are expected: a refusal often throws, and a navigation destroys the page.
    const done = (
      one.place === 'page' ? page.evaluate(run, input) : appWorker.evaluate(run, input)
    ).catch(() => {});
    await Promise.race([done, sleep(3_000)]);
    const end = Date.now() + WAIT_MS[mode];
    while (Date.now() < end && !received(marker)) await sleep(50);
  }

  async function runAll(some: Case[], atOnce: number): Promise<void> {
    const queue = some.flatMap((one) => [
      { one, mode: 'csp' as const },
      { one, mode: 'open' as const },
    ]);
    /** Uses the same tab again and again, because opening one is slow. The document is new. */
    async function runQueue(): Promise<void> {
      let tab = await browser.newPage();
      for (let next = queue.shift(); next; next = queue.shift()) {
        await runCase(tab, next.one, next.mode);
        if (!next.one.attempt.leaves) continue;
        await tab.close();
        tab = await browser.newPage();
      }
      await tab.close();
    }
    await Promise.all(Array.from({ length: atOnce }, runQueue));
  }
  await runAll(
    cases.filter(({ attempt }) => !attempt.alone),
    AT_ONCE,
  );
  await runAll(
    cases.filter(({ attempt }) => attempt.alone),
    1,
  );

  // Read at the very end, so that a request that arrives late still counts.
  return cases.map((one) => {
    const verdict = received(markerOf(one, 'csp'))
      ? 'LEAKS'
      : received(markerOf(one, 'open'))
        ? 'blocked'
        : 'not proven';
    return { name: one.attempt.name, place: one.place, target: one.target, verdict };
  });
}
