# What can leave the page

Written by `make e2e` on 2026-12-26. Do not edit it by hand.

Contrejour promises that an email never leaves the device. This report checks how far that is true.

The page under test is the one that we deploy: one HTML file, `web/dist/index.html`, with the same
headers. Its Content Security Policy (CSP) is the list of what the browser lets it load:

```
default-src 'none';
script-src 'sha256-8039mm4kFhXcDnaBOVOaCQbAk+7YR1+DR0lqSYTRABI=' 'wasm-unsafe-eval';
worker-src blob:;
font-src data:;
style-src 'sha256-4L7wKZBb/YKcWt0EosZCbVOrSZJUmorkc/cLdhm6HJo=';
img-src data:;
connect-src 'none';
form-action 'none';
base-uri 'none';
frame-ancestors 'none';
webrtc 'block'
```

The script and the style are inside the page, and each one is allowed by the hash of its content. The
code of the worker is inside too. So no address of our own site is allowed, not even for a script.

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

Requests, connections and packets received once the core was ready, while the page showed an example
and then opened a file.

| Browser | online | offline |
| --- | --- | --- |
| Chromium | 0 | 0 |
| Firefox | 0 | 0 |
| WebKit | 0 | 0 |

## The result in numbers

Number of attempts for each result. The next two sections show them one by one.

| Browser | LEAKS | blocked | not proven |
| --- | --- | --- | --- |
| Chromium | 11 | 86 | 5 |
| Firefox | 11 | 80 | 11 |
| WebKit | 11 | 79 | 12 |

Three ways out remain, and no CSP closes them today: the page can go to another address, it can use
WebRTC, and it can ask the browser to connect to a server early. Hostile code would need to be in our page
to use them. None of them works from the worker, where the email is read.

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
| importScripts | - | blocked | - | blocked | - | blocked |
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

The data would end up in the logs of our host. A CSP does not look at the query string, so a policy that
allows our own site would let these pass. Ours does not.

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
| script src | blocked | - | blocked | - | blocked | - |
| dynamic import | blocked | blocked | blocked | blocked | blocked | blocked |
| new Worker | blocked | blocked | blocked | blocked | blocked | blocked |
| new SharedWorker | blocked | - | blocked | - | blocked | - |
| importScripts | - | blocked | - | blocked | - | blocked |
| importScripts in a blob worker | blocked | blocked | blocked | blocked | blocked | blocked |
| service worker | blocked | - | blocked | - | blocked | - |
| Image | blocked | - | blocked | - | blocked | - |
| CSS background-image | blocked | - | blocked | - | blocked | - |
| CSS @import | blocked | - | blocked | - | blocked | - |
| FontFace | blocked | blocked | blocked | blocked | blocked | blocked |
| video | blocked | - | blocked | - | blocked | - |
| audio | blocked | - | blocked | - | blocked | - |
| link stylesheet | blocked | - | blocked | - | blocked | - |
| link preload | blocked | - | blocked | - | blocked | - |
| link modulepreload | blocked | - | blocked | - | blocked | - |
| link prefetch | blocked | - | blocked | - | not proven | - |
| link manifest | blocked | - | not proven | - | blocked | - |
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

## Size of the page

In bytes:

| Raw | gzip | brotli |
| --- | --- | --- |
| 2648605 | 1072377 | 906510 |
