import { expect, it } from 'vitest';
import { usesTheNetwork } from './requests.ts';

it('only counts what goes over the network', () => {
  for (const url of [
    'https://a.example/x.png',
    'http://127.0.0.1/font.woff2',
    '/data:',
    'ws://a',
  ]) {
    expect(usesTheNetwork(url), url).toBe(true);
  }
  for (const url of ['data:font/woff2;base64,AAAA', 'blob:https://a.example/1', 'DATA:,x']) {
    expect(usesTheNetwork(url), url).toBe(false);
  }
});
