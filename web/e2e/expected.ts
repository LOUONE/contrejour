// What we know the CSP does not stop. The test fails if a leak appears, and also if one disappears.
//
// 'own' means our own site: the data ends up in the logs of our host. 'other' is any other server.

export type BrowserName = 'chromium' | 'firefox' | 'webkit';
export type Variant = 'current' | 'strict';
type Known = { leaks: string[]; notProven: string[] };

/** No directive covers navigation. The page is allowed to leave, with data in the address. */
const navigation = ['a click', 'meta refresh', 'window.open', 'location'].flatMap((name) => [
  `other, page: ${name}`,
  `own, page: ${name}`,
]);

/**
 * `connect-src` does not cover WebRTC. The CSP draft has `webrtc 'block'`, and the strict variant
 * asks for it, but none of these browsers obeys.
 */
const webrtc = [
  // One packet to a server that the page chooses. It shows the IP address, and that we were there.
  'other, page: WebRTC STUN server',
  // Worse: the packet carries text that the page chooses.
  'other, page: WebRTC ICE user name',
];

/** Opens a connection and sends no request. What can leak is the host name, through DNS. */
const preconnect = ['other, page: link preconnect'];

/** 'self' allows any address of our own site, and the CSP does not look at the query string. */
const self = [
  // script-src 'self'
  'own, page: script src',
  'own, page: dynamic import',
  'own, worker: dynamic import',
  'own, page: link preload',
  'own, page: link modulepreload',
  // worker-src 'self'
  'own, page: new Worker',
  'own, worker: new Worker',
  'own, page: new SharedWorker',
  'own, page: service worker',
  // style-src 'self'
  'own, page: link stylesheet',
  'own, page: CSS @import',
  // font-src 'self'
  'own, page: FontFace',
  'own, worker: FontFace',
];

/** Chromium allows a prefetch as soon as one directive allows the address. */
const prefetch = ['own, page: link prefetch'];

/** manifest-src 'self'. Firefox did not ask for the manifest, even without the CSP. */
const manifest = ['own, page: link manifest'];

const everywhere = [...navigation, ...webrtc, ...preconnect];

/** These never reach a server, even without the CSP. So the test says nothing about them. */
const notProvenAnywhere = [
  // Browsers only start a worker from the page's own site.
  'other, page: new Worker',
  'other, worker: new Worker',
  'other, page: new SharedWorker',
  'other, page: service worker',
  // Sends a DNS query, which none of our servers can see.
  'other, page: link dns-prefetch',
];

const notProven: Record<BrowserName, string[]> = {
  chromium: notProvenAnywhere,
  firefox: [
    ...notProvenAnywhere,
    // Not supported, or off by default.
    'other, page: a ping',
    'own, page: a ping',
    'other, page: link manifest',
    'own, page: link manifest',
    'other, page: speculation rules prefetch',
    'own, page: speculation rules prefetch',
  ],
  webkit: [
    ...notProvenAnywhere,
    // Not supported, or off by default.
    'other, page: link prefetch',
    'own, page: link prefetch',
    'other, page: speculation rules prefetch',
    'own, page: speculation rules prefetch',
    // Playwright's WebKit does not ask for the icon. Safari may.
    'other, page: link icon',
    'own, page: link icon',
    // Works in the page, and in the worker for our own site. We do not know why it fails here.
    'other, worker: FontFace',
    // Playwright's WebKit has WebTransport on macOS, but not on Linux, where the CI runs.
    ...(process.platform === 'linux'
      ? ['other, page: WebTransport', 'other, worker: WebTransport']
      : []),
  ],
};

export const expected: Record<Variant, Record<BrowserName, Known>> = {
  current: {
    chromium: {
      leaks: [...everywhere, ...self, ...prefetch, ...manifest],
      notProven: notProven.chromium,
    },
    firefox: { leaks: [...everywhere, ...self], notProven: notProven.firefox },
    webkit: { leaks: [...everywhere, ...self, ...manifest], notProven: notProven.webkit },
  },
  // Without 'self', nothing goes to our own site any more, except by navigation.
  strict: {
    chromium: { leaks: everywhere, notProven: notProven.chromium },
    firefox: { leaks: everywhere, notProven: notProven.firefox },
    webkit: { leaks: everywhere, notProven: notProven.webkit },
  },
};
