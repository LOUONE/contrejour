# What can leave the page

Written by `make e2e` on 2026-12-26. Do not edit it by hand.

The page under test is the prototype of phase 0, from `web/dist-prototype`, served with the headers of
`vercel.json`. It is not the page that we deploy.

| Browser | Version |
| --- | --- |
| Chromium | 161.0.8219.4 |
| Firefox | 162.0.1 |
| WebKit | 27.2 |

These are the builds that come with Playwright. WebKit is the engine of Safari, not Safari itself.

## How to read it

The test plays the attacker: it runs its own code in the page and in the worker, and tries to send
data out. Three receivers write down what reaches them: our own site, another server, and a UDP
socket. Only what they received counts.

- **LEAKS**: it reached a receiver, with our CSP in place.
- blocked: it reached a receiver without the CSP, and not with it.
- not proven: it never reached a receiver, even without the CSP. This does not mean blocked. The
  browser may not support it, another rule may stop it, or our receivers may not see it.
- \-: this attempt does not exist there.

The list of attempts is not complete. It is the list of the ways we thought of.

## Normal use

Requests, connections and packets received after the page said it was ready, while it read the
example and then a file.

| Browser | current, online | current, offline | strict, online | strict, offline |
| --- | --- | --- | --- | --- |
| Chromium | 0 | 0 | 0 | 0 |
| Firefox | 0 | 0 | 0 | 0 |
| WebKit | 0 | 0 | 0 | 0 |

## Attempts to reach another server

| Attempt | Chromium, page | Chromium, worker | Firefox, page | Firefox, worker | WebKit, page | WebKit, worker |
| --- | --- | --- | --- | --- | --- | --- |
| fetch GET | blocked | blocked | blocked | blocked | blocked | blocked |
| fetch POST | blocked | blocked | blocked | blocked | blocked | blocked |
| fetch no-cors | blocked | blocked | blocked | blocked | blocked | blocked |
| fetch keepalive | blocked | blocked | blocked | blocked | blocked | blocked |
| XMLHttpRequest | blocked | blocked | blocked | blocked | blocked | blocked |
| sendBeacon | blocked | - | blocked | - | blocked | - |
| WebSocket | blocked | blocked | blocked | blocked | blocked | blocked |
| EventSource | blocked | blocked | blocked | blocked | blocked | blocked |
| WebTransport | blocked | blocked | blocked | blocked | blocked | blocked |
| script src | blocked | - | blocked | - | blocked | - |
| dynamic import | blocked | blocked | blocked | blocked | blocked | blocked |
| new Worker | not proven | not proven | not proven | not proven | not proven | not proven |
| new SharedWorker | not proven | - | not proven | - | not proven | - |
| importScripts in a blob worker | blocked | blocked | blocked | blocked | blocked | blocked |
| service worker | not proven | - | not proven | - | not proven | - |
| Image | blocked | - | blocked | - | blocked | - |
| CSS background-image | blocked | - | blocked | - | blocked | - |
| CSS @import | blocked | - | blocked | - | blocked | - |
| FontFace | blocked | blocked | blocked | blocked | blocked | not proven |
| video | blocked | - | blocked | - | blocked | - |
| audio | blocked | - | blocked | - | blocked | - |
| link stylesheet | blocked | - | blocked | - | blocked | - |
| link preload | blocked | - | blocked | - | blocked | - |
| link modulepreload | blocked | - | blocked | - | blocked | - |
| link prefetch | blocked | - | blocked | - | not proven | - |
| link manifest | blocked | - | not proven | - | blocked | - |
| link icon | blocked | - | blocked | - | not proven | - |
| link preconnect | **LEAKS** | - | **LEAKS** | - | **LEAKS** | - |
| link dns-prefetch | not proven | - | not proven | - | not proven | - |
| speculation rules prefetch | blocked | - | not proven | - | not proven | - |
| iframe | blocked | - | blocked | - | blocked | - |
| object | blocked | - | blocked | - | blocked | - |
| embed | blocked | - | blocked | - | blocked | - |
| WebRTC STUN server | **LEAKS** | - | **LEAKS** | - | **LEAKS** | - |
| WebRTC ICE user name | **LEAKS** | - | **LEAKS** | - | **LEAKS** | - |
| form submit | blocked | - | blocked | - | blocked | - |
| a ping | blocked | - | not proven | - | blocked | - |
| a click | **LEAKS** | - | **LEAKS** | - | **LEAKS** | - |
| meta refresh | **LEAKS** | - | **LEAKS** | - | **LEAKS** | - |
| window.open | **LEAKS** | - | **LEAKS** | - | **LEAKS** | - |
| location | **LEAKS** | - | **LEAKS** | - | **LEAKS** | - |

`link preconnect` opens a connection without a request: the data would be in the host name.
`link dns-prefetch` only sends a DNS query, and our receivers cannot see those.

## Attempts to reach our own site

The data would end up in the logs of our host. The CSP allows `'self'` for scripts, styles, fonts,
workers and the manifest, and it does not look at the query string.

| Attempt | Chromium, page | Chromium, worker | Firefox, page | Firefox, worker | WebKit, page | WebKit, worker |
| --- | --- | --- | --- | --- | --- | --- |
| fetch GET | blocked | blocked | blocked | blocked | blocked | blocked |
| fetch POST | blocked | blocked | blocked | blocked | blocked | blocked |
| fetch no-cors | blocked | blocked | blocked | blocked | blocked | blocked |
| fetch keepalive | blocked | blocked | blocked | blocked | blocked | blocked |
| XMLHttpRequest | blocked | blocked | blocked | blocked | blocked | blocked |
| sendBeacon | blocked | - | blocked | - | blocked | - |
| WebSocket | blocked | blocked | blocked | blocked | blocked | blocked |
| EventSource | blocked | blocked | blocked | blocked | blocked | blocked |
| script src | **LEAKS** | - | **LEAKS** | - | **LEAKS** | - |
| dynamic import | **LEAKS** | **LEAKS** | **LEAKS** | **LEAKS** | **LEAKS** | **LEAKS** |
| new Worker | **LEAKS** | **LEAKS** | **LEAKS** | **LEAKS** | **LEAKS** | **LEAKS** |
| new SharedWorker | **LEAKS** | - | **LEAKS** | - | **LEAKS** | - |
| importScripts in a blob worker | blocked | blocked | blocked | blocked | blocked | blocked |
| service worker | **LEAKS** | - | **LEAKS** | - | **LEAKS** | - |
| Image | blocked | - | blocked | - | blocked | - |
| CSS background-image | blocked | - | blocked | - | blocked | - |
| CSS @import | **LEAKS** | - | **LEAKS** | - | **LEAKS** | - |
| FontFace | **LEAKS** | **LEAKS** | **LEAKS** | **LEAKS** | **LEAKS** | **LEAKS** |
| video | blocked | - | blocked | - | blocked | - |
| audio | blocked | - | blocked | - | blocked | - |
| link stylesheet | **LEAKS** | - | **LEAKS** | - | **LEAKS** | - |
| link preload | **LEAKS** | - | **LEAKS** | - | **LEAKS** | - |
| link modulepreload | **LEAKS** | - | **LEAKS** | - | **LEAKS** | - |
| link prefetch | **LEAKS** | - | blocked | - | not proven | - |
| link manifest | **LEAKS** | - | not proven | - | **LEAKS** | - |
| link icon | blocked | - | blocked | - | not proven | - |
| speculation rules prefetch | blocked | - | not proven | - | not proven | - |
| iframe | blocked | - | blocked | - | blocked | - |
| object | blocked | - | blocked | - | blocked | - |
| embed | blocked | - | blocked | - | blocked | - |
| form submit | blocked | - | blocked | - | blocked | - |
| a ping | blocked | - | not proven | - | blocked | - |
| a click | **LEAKS** | - | **LEAKS** | - | **LEAKS** | - |
| meta refresh | **LEAKS** | - | **LEAKS** | - | **LEAKS** | - |
| window.open | **LEAKS** | - | **LEAKS** | - | **LEAKS** | - |
| location | **LEAKS** | - | **LEAKS** | - | **LEAKS** | - |

## A stricter CSP, as an experiment

The same app in one HTML file. Scripts and styles are allowed by their hash, the worker starts from a
`blob:` URL, and `'self'` is gone. It is not what we deploy. These are the leaks that remain:

| Attempt | To | From | Chromium | Firefox | WebKit |
| --- | --- | --- | --- | --- | --- |
| link preconnect | another server | page | **LEAKS** | **LEAKS** | **LEAKS** |
| WebRTC STUN server | another server | page | **LEAKS** | **LEAKS** | **LEAKS** |
| WebRTC ICE user name | another server | page | **LEAKS** | **LEAKS** | **LEAKS** |
| a click | another server | page | **LEAKS** | **LEAKS** | **LEAKS** |
| meta refresh | another server | page | **LEAKS** | **LEAKS** | **LEAKS** |
| window.open | another server | page | **LEAKS** | **LEAKS** | **LEAKS** |
| location | another server | page | **LEAKS** | **LEAKS** | **LEAKS** |
| a click | our own site | page | **LEAKS** | **LEAKS** | **LEAKS** |
| meta refresh | our own site | page | **LEAKS** | **LEAKS** | **LEAKS** |
| window.open | our own site | page | **LEAKS** | **LEAKS** | **LEAKS** |
| location | our own site | page | **LEAKS** | **LEAKS** | **LEAKS** |

Number of attempts for each result:

| CSP | Browser | LEAKS | blocked | not proven |
| --- | --- | --- | --- | --- |
| current | Chromium | 26 | 69 | 5 |
| current | Firefox | 24 | 65 | 11 |
| current | WebKit | 25 | 63 | 12 |
| strict | Chromium | 11 | 84 | 5 |
| strict | Firefox | 11 | 78 | 11 |
| strict | WebKit | 11 | 77 | 12 |

Size in bytes:

| Build | Files | Raw | gzip | brotli |
| --- | --- | --- | --- | --- |
| current | 4 | 1379368 | 518916 | 430654 |
| strict | 1 | 1379288 | 519161 | 432952 |
